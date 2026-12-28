import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AppError, isAppError, type ErrorCode } from '@/domain/errors'
import type { Permission } from '@/domain/permissions'
import { recordAudit, type RequestMeta } from './audit'
import { config } from './config'
import { db } from './db/client'
import { requirePermission } from './guards'
import { loadSession, SESSION_COOKIE, type AuthContext } from './sessions'

export type Access = { kind: 'public' } | { kind: 'session'; duringPasswordChange?: true } | { kind: 'permission'; permission: Permission }

type RouteContext = { params?: Promise<Record<string, string | string[] | undefined> | undefined> } | undefined

export type UploadedFile = { name: string; bytes: Uint8Array }

export type MultipartForm<T> = { fields: T; files: UploadedFile[] }

export type StreamedBody = { body: ReadableStream<Uint8Array>; bytes: number }

type HandlerInput<TBody, TQuery, TAccess extends Access, TForm> = {
  request: Request
  upload: UploadedFile | undefined
  stream: StreamedBody | undefined
  form: TForm
  ctx: TAccess extends { kind: 'public' } ? AuthContext | null : AuthContext
  body: TBody
  query: TQuery
  params: Record<string, string>
  meta: RequestMeta
}

export type RouteDoc = {
  tag: 'Autentikasi' | 'Pengguna' | 'Sesi' | 'Produsen' | 'Stasiun' | 'Peran' | 'Sumber data' | 'PO' | 'Packing' | 'Rekaman' | 'Pengiriman' | 'Monitor' | 'Pengumuman' | 'Audit' | 'Sistem'
  summary: string
  description?: string
  success: { status: 200 | 201 | 204; schema?: z.ZodType; contentType?: 'application/json' | 'text/csv' | 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' | 'file' | 'video' }
  errors?: ErrorCode[]
  stepUp?: 'always' | 'target-superadmin'
}

type RouteDefinition<TBody extends z.ZodType | undefined, TQuery extends z.ZodType | undefined, TAccess extends Access, TForm extends z.ZodType | undefined> = {
  access: TAccess
  doc: RouteDoc
  body?: TBody
  query?: TQuery
  maxBodyBytes?: number
  upload?: { maxBytes: number }
  stream?: { maxBytes: number }
  form?: { maxBytes: number; fields: TForm }
  handler: (
    input: HandlerInput<
      TBody extends z.ZodType ? z.infer<TBody> : undefined,
      TQuery extends z.ZodType ? z.infer<TQuery> : undefined,
      TAccess,
      TForm extends z.ZodType ? MultipartForm<z.infer<TForm>> : undefined
    >,
  ) => Promise<Response>
}

export type RouteMetadata = { access: Access; doc: RouteDoc; body?: z.ZodType; query?: z.ZodType; upload?: { maxBytes: number }; stream?: { maxBytes: number }; form?: { maxBytes: number; fields: z.ZodType | undefined } }

export type RouteHandler = ((request: Request, context: RouteContext) => Promise<Response>) & RouteMetadata

const DEFAULT_MAX_BODY_BYTES = 64 * 1024
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export const readCookie = (request: Request, name: string): string | undefined => {
  const header = request.headers.get('cookie')
  if (!header) return undefined
  for (const part of header.split(';')) {
    const at = part.indexOf('=')
    if (at > 0 && part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim())
  }
  return undefined
}

export const requestMeta = (request: Request): RequestMeta => {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').map(value => value.trim()).filter(Boolean)
  return {
    requestId: randomUUID(),
    ip: (forwarded?.at(-1) ?? request.headers.get('x-real-ip') ?? 'unknown').slice(0, 45),
    userAgent: request.headers.get('user-agent') ?? '',
  }
}

export const json = (data: unknown, status = 200, headers: HeadersInit = {}): Response =>
  new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  })

const zodFields = (error: z.ZodError): Record<string, string> => {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_'
    fields[key] ??= issue.message
  }
  return fields
}

const errorResponse = (error: AppError): Response =>
  json(
    { error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } },
    error.status,
    error.retryAfterSeconds ? { 'retry-after': String(error.retryAfterSeconds) } : {},
  )

const joinChunks = (chunks: readonly Uint8Array[], size: number): Uint8Array<ArrayBuffer> => {
  const joined = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return joined
}

const readCapped = async (request: Request, maxBytes: number, tooLarge: AppError): Promise<Uint8Array<ArrayBuffer>> => {
  if (Number(request.headers.get('content-length') ?? '0') > maxBytes) throw tooLarge
  const reader = request.body?.getReader()
  if (!reader) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let size = 0
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw tooLarge
    }
    chunks.push(next.value)
  }
  return joinChunks(chunks, size)
}

const readJsonBody = async (request: Request, maxBytes: number): Promise<unknown> => {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) throw new AppError('UNSUPPORTED_MEDIA_TYPE')
  const text = new TextDecoder().decode(await readCapped(request, maxBytes, new AppError('PAYLOAD_TOO_LARGE')))
  try {
    return JSON.parse(text)
  } catch {
    throw new AppError('VALIDATION_FAILED', { message: 'Isi permintaan bukan JSON yang valid.' })
  }
}

const megabytes = (bytes: number): number => Math.round(bytes / (1024 * 1024))

const readUpload = async (request: Request, maxBytes: number): Promise<UploadedFile> => {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/octet-stream'))
    throw new AppError('UNSUPPORTED_MEDIA_TYPE', { message: 'Kirim file sebagai application/octet-stream.' })
  let name = ''
  try {
    name = decodeURIComponent(request.headers.get('x-file-name') ?? '').trim()
  } catch {
    name = ''
  }
  if (name.length < 1 || name.length > 200) throw new AppError('VALIDATION_FAILED', { message: 'Nama file wajib dikirim.' })
  const tooLarge = new AppError('PAYLOAD_TOO_LARGE', { message: `File lebih dari ${megabytes(maxBytes)} MB.` })
  return { name, bytes: await readCapped(request, maxBytes, tooLarge) }
}

const EMPTY_STREAM = (): ReadableStream<Uint8Array> => new ReadableStream({ start: controller => controller.close() })

const readStream = (request: Request, maxBytes: number): StreamedBody => {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/octet-stream'))
    throw new AppError('UNSUPPORTED_MEDIA_TYPE', { message: 'Kirim file sebagai application/octet-stream.' })
  const declared = Number(request.headers.get('content-length') ?? '')
  if (!Number.isInteger(declared) || declared < 1) throw new AppError('VALIDATION_FAILED', { message: 'Ukuran file (Content-Length) wajib dikirim.' })
  if (declared > maxBytes) throw new AppError('PAYLOAD_TOO_LARGE', { message: `File lebih dari ${megabytes(maxBytes)} MB.` })
  let seen = 0
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      seen += chunk.byteLength
      if (seen > declared) return controller.error(new AppError('PAYLOAD_TOO_LARGE', { message: 'Isi file lebih panjang dari Content-Length.' }))
      controller.enqueue(chunk)
    },
  })
  return { body: (request.body ?? EMPTY_STREAM()).pipeThrough(counter), bytes: declared }
}

export const readMultipartForm = async (request: Request, maxBytes: number): Promise<{ fields: Record<string, string>; files: UploadedFile[] }> => {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) throw new AppError('UNSUPPORTED_MEDIA_TYPE', { message: 'Kirim file sebagai multipart/form-data.' })
  const bytes = await readCapped(request, maxBytes, new AppError('PAYLOAD_TOO_LARGE', { message: `Isi permintaan lebih dari ${megabytes(maxBytes)} MB.` }))
  const form = await new Response(bytes, { headers: { 'content-type': contentType } }).formData().catch(() => {
    throw new AppError('VALIDATION_FAILED', { message: 'Isi permintaan multipart tidak valid.' })
  })
  const fields: Record<string, string> = {}
  const files: UploadedFile[] = []
  for (const [key, value] of form.entries()) {
    if (typeof value === 'string') fields[key] = value
    else if (key === 'files') files.push({ name: value.name, bytes: new Uint8Array(await value.arrayBuffer()) })
  }
  return { fields, files }
}

const parseWith = <T extends z.ZodType>(schema: T, value: unknown): z.infer<T> => {
  const result = schema.safeParse(value)
  if (!result.success) throw new AppError('VALIDATION_FAILED', { fields: zodFields(result.error) })
  return result.data
}

const flatParams = (raw: Record<string, string | string[] | undefined>): Record<string, string> =>
  Object.fromEntries(Object.entries(raw).flatMap(([key, value]) => (typeof value === 'string' ? [[key, value]] : [])))

const authorize = (access: Access, ctx: AuthContext | null): AuthContext | null => {
  if (access.kind === 'public') return ctx
  if (!ctx) throw new AppError('UNAUTHENTICATED')
  if (ctx.mustChangePassword && !(access.kind === 'session' && access.duringPasswordChange)) throw new AppError('PASSWORD_CHANGE_REQUIRED')
  if (access.kind === 'permission') requirePermission(ctx, access.permission)
  return ctx
}

export const defineRoute = <
  TBody extends z.ZodType | undefined = undefined,
  TQuery extends z.ZodType | undefined = undefined,
  TAccess extends Access = Access,
  TForm extends z.ZodType | undefined = undefined,
>(
  definition: RouteDefinition<TBody, TQuery, TAccess, TForm>,
): RouteHandler => {
  const handle = async (request: Request, context: RouteContext): Promise<Response> => {
    const meta = requestMeta(request)
    let ctx: AuthContext | null = null
    let response: Response
    try {
      if (!SAFE_METHODS.has(request.method) && request.headers.get('origin') !== config().appOrigin) throw new AppError('ORIGIN_MISMATCH')
      ctx = await loadSession(readCookie(request, SESSION_COOKIE))
      const authorized = authorize(definition.access, ctx)
      const body = definition.body ? parseWith(definition.body, await readJsonBody(request, definition.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES)) : undefined
      const upload = definition.upload ? await readUpload(request, definition.upload.maxBytes) : undefined
      const stream = definition.stream ? readStream(request, definition.stream.maxBytes) : undefined
      const multipart = definition.form ? await readMultipartForm(request, definition.form.maxBytes) : undefined
      const form = multipart && definition.form?.fields ? { fields: parseWith(definition.form.fields, multipart.fields), files: multipart.files } : undefined
      const query = definition.query ? parseWith(definition.query, Object.fromEntries(new URL(request.url).searchParams)) : undefined
      response = await definition.handler({
        request,
        upload,
        stream,
        form: form as never,
        ctx: authorized as HandlerInput<never, never, TAccess, never>['ctx'],
        body: body as never,
        query: query as never,
        params: flatParams((await context?.params) ?? {}),
        meta,
      })
    } catch (error) {
      if (isAppError(error)) {
        if ((error.code === 'FORBIDDEN' || error.code === 'OUT_OF_SCOPE' || error.code === 'STEP_UP_REQUIRED') && ctx) {
          await recordAudit(db(), meta, {
            action: 'access.denied',
            outcome: 'denied',
            actorUserId: ctx.userId,
            actorSessionId: ctx.sessionId,
            targetType: 'route',
            targetId: `${request.method} ${new URL(request.url).pathname}`.slice(0, 64),
            reason: error.code,
          })
        }
        response = errorResponse(error)
      } else {
        process.stderr.write(`[${meta.requestId}] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
        response = errorResponse(new AppError('INTERNAL'))
      }
    }
    response.headers.set('x-request-id', meta.requestId)
    if (!response.headers.has('cache-control')) response.headers.set('cache-control', 'no-store')
    return response
  }
  return Object.assign(handle, { access: definition.access, doc: definition.doc, body: definition.body, query: definition.query, upload: definition.upload, stream: definition.stream, form: definition.form })
}

export const sessionCookie = (token: string, expiresAt: Date): string =>
  [`${SESSION_COOKIE}=${encodeURIComponent(token)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Expires=${expiresAt.toUTCString()}`, ...(config().secureCookies ? ['Secure'] : [])].join('; ')

export const clearedSessionCookie = (): string =>
  [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0', ...(config().secureCookies ? ['Secure'] : [])].join('; ')
