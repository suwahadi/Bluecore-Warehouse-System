import { readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { ERROR_STATUS, type ErrorCode } from '@/domain/errors'
import { PERMISSIONS } from '@/domain/permissions'
import { SOURCE_KINDS } from '@/domain/sources/versions'
import { ROLE_LABEL } from '@/domain/roles'
import { errorResponse } from './api-responses'
import type { Access, RouteDoc, RouteHandler } from './http'

export type ApiRoute = { path: string; method: string; handler: RouteHandler }

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

const TAGS: Array<{ name: RouteDoc['tag']; description: string }> = [
  { name: 'Autentikasi', description: 'Masuk dengan username dan password, ganti password, sesi, dan konfirmasi password superadmin.' },
  { name: 'Pengguna', description: 'Akun, peran, produsen, status, dan password sementara.' },
  { name: 'Sesi', description: 'Sesi aktif dan pencabutannya.' },
  { name: 'Produsen', description: 'Produsen yang dilayani Bluecore.' },
  { name: 'Stasiun', description: 'Stasiun packing ST-NN per produsen.' },
  { name: 'Peran', description: 'Matriks peran dan izin.' },
  { name: 'Sumber data', description: 'Sumber data PO, produk, dan standar kardus.' },
  { name: 'PO', description: 'PO, tanggal produksi, dan label kardus.' },
  { name: 'Packing', description: 'Stasiun packing: buka kardus dari NOMOR PO, pindah kardus fisik, Hold, batal, tutup, dan batalkan packing.' },
  { name: 'Rekaman', description: 'Arsip video rekaman packing: unggah dari kios, cari, putar, Legal hold, dan masa simpan 90 hari.' },
  { name: 'Pengiriman', description: 'Surat jalan: cetak, validasi dengan file bertanda tangan, batalkan, cetak ulang, serta data pengirim dan penerima.' },
  { name: 'Monitor', description: 'Angka Monitor kardus produsen sendiri untuk layar jauh.' },
  { name: 'Pengumuman', description: 'Pengumuman Superadmin untuk Admin produsen terpilih, dan Admin untuk Staf produsennya.' },
  { name: 'Audit', description: 'Log audit yang tidak bisa diubah.' },
  { name: 'Sistem', description: 'Status aplikasi.' },
]

const DESCRIPTION = [
  'API tahap 1 Bluecore Warehouse: akun, peran, produsen, sesi, password, stasiun packing, dan audit.',
  'Spesifikasi produk: docs/prd-tahap-1-rbac.md. File ini dibuat dari kode dengan `npm run openapi` dan diperiksa oleh tes.',
  'Konvensi: JSON UTF-8. Waktu dalam ISO 8601 UTC. Autentikasi memakai cookie sesi bc_session (HttpOnly, SameSite=Lax).',
  'Setiap permintaan yang mengubah data wajib membawa header Origin yang sama dengan APP_ORIGIN. Isi permintaan wajib application/json dan field yang tidak dikenal ditolak, kecuali unggah file sumber data yang dikirim sebagai application/octet-stream dengan header x-file-name, unggah video rekaman yang dikirim sebagai application/octet-stream dengan header Content-Length, dan validasi surat jalan yang dikirim sebagai multipart/form-data.',
  'Perubahan pada data yang sudah ada membawa field version. Daftar memakai cursor dan limit. Setiap respons membawa header x-request-id yang juga tercatat di log audit.',
].join('\n\n')

const routeFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? routeFiles(path.join(dir, entry.name)) : entry.name === 'route.ts' ? [path.join(dir, entry.name)] : [],
  )

export const loadApiRoutes = async (appDir: string): Promise<ApiRoute[]> => {
  const routes: ApiRoute[] = []
  for (const file of routeFiles(path.join(appDir, 'api', 'v1'))) {
    const segments = path.relative(appDir, path.dirname(file)).split(path.sep)
    const apiPath = '/' + segments.map(segment => segment.replace(/^\[(.+)\]$/, '{$1}')).join('/')
    const module = (await import(pathToFileURL(file).href)) as Record<string, RouteHandler | undefined>
    for (const method of METHODS) {
      const handler = module[method]
      if (handler) routes.push({ path: apiPath, method, handler })
    }
  }
  return routes.sort((a, b) => a.path.localeCompare(b.path) || METHODS.indexOf(a.method as never) - METHODS.indexOf(b.method as never))
}

const jsonSchema = (schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> => {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema, { io, unrepresentable: 'any' }) as Record<string, unknown>
  return rest
}

const stepUpOf = (route: ApiRoute): RouteDoc['stepUp'] => {
  const { access, doc } = route.handler
  if (doc.stepUp) return doc.stepUp
  return access.kind === 'permission' && PERMISSIONS[access.permission].stepUp ? 'always' : undefined
}

const routeErrors = (route: ApiRoute): ErrorCode[] => {
  const { access, doc, body, query, upload, stream, form } = route.handler
  const codes = new Set<ErrorCode>(doc.errors ?? [])
  if (route.method !== 'GET') codes.add('ORIGIN_MISMATCH')
  if (access.kind !== 'public') codes.add('UNAUTHENTICATED')
  if (access.kind === 'permission') codes.add('FORBIDDEN')
  if (access.kind !== 'public' && !(access.kind === 'session' && access.duringPasswordChange)) codes.add('PASSWORD_CHANGE_REQUIRED')
  if (stepUpOf(route)) codes.add('STEP_UP_REQUIRED')
  if (body || upload || stream || form) ['VALIDATION_FAILED', 'UNSUPPORTED_MEDIA_TYPE', 'PAYLOAD_TOO_LARGE'].forEach(code => codes.add(code as ErrorCode))
  if (query) codes.add('VALIDATION_FAILED')
  if (route.path.includes('{')) codes.add('NOT_FOUND')
  codes.add('INTERNAL')
  return [...codes].sort()
}

const accessText = (access: Access): string => {
  if (access.kind === 'public') return 'Akses: publik, tanpa sesi.'
  if (access.kind === 'session') return access.duringPasswordChange ? 'Akses: semua akun yang sudah masuk, termasuk yang masih wajib mengganti password.' : 'Akses: semua akun yang sudah masuk.'
  const roles = PERMISSIONS[access.permission].roles.map(role => ROLE_LABEL[role]).join(', ')
  return `Akses: izin \`${access.permission}\` (${roles}).`
}

const STEP_UP_TEXT: Record<NonNullable<RouteDoc['stepUp']>, string> = {
  always: 'Konfirmasi: wajib konfirmasi password akun ini yang masih berlaku (POST /api/v1/auth/step-up).',
  'target-superadmin': 'Konfirmasi: wajib konfirmasi password superadmin yang masih berlaku bila akun yang dibuat atau diubah adalah, atau menjadi, Superadmin (POST /api/v1/auth/step-up).',
}

const operationId = (route: ApiRoute): string =>
  route.method.toLowerCase() +
  route.path
    .replace('/api/v1/', '')
    .split('/')
    .map(segment => (segment.startsWith('{') ? 'ById' : segment.split('-').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join('')))
    .join('')

const PATH_PARAMETER_SCHEMAS: Record<string, Record<string, unknown>> = {
  source: { type: 'string', enum: [...SOURCE_KINDS] },
  n: { type: 'integer', minimum: 1 },
}

const requestBody = (route: ApiRoute): Record<string, unknown> | undefined => {
  const { body, upload, stream, form } = route.handler
  if (upload || stream) return { required: true, content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } }
  if (form) {
    const fields = (form.fields ? jsonSchema(form.fields, 'input') : { type: 'object', properties: {} }) as { properties?: Record<string, unknown>; required?: string[] }
    const schema = { ...fields, properties: { ...fields.properties, files: { type: 'array', items: { type: 'string', format: 'binary' } } }, required: [...(fields.required ?? []), 'files'] }
    return { required: true, content: { 'multipart/form-data': { schema } } }
  }
  if (body) return { required: true, content: { 'application/json': { schema: jsonSchema(body, 'input') } } }
  return undefined
}

const parameters = (route: ApiRoute): unknown[] => {
  const pathParams = [...route.path.matchAll(/\{(\w+)\}/g)].map(match => ({
    name: match[1],
    in: 'path',
    required: true,
    schema: PATH_PARAMETER_SCHEMAS[match[1] ?? ''] ?? { type: 'string', format: 'uuid' },
  }))
  const headerParams = [
    ...(route.handler.upload ? [{ name: 'x-file-name', in: 'header', required: true, description: 'Nama file asli, di-encode dengan encodeURIComponent.', schema: { type: 'string' } }] : []),
    ...(route.handler.stream ? [{ name: 'content-length', in: 'header', required: true, description: 'Ukuran file dalam byte. Isi yang lebih panjang ditolak saat dibaca.', schema: { type: 'integer', minimum: 1 } }] : []),
    ...(route.handler.doc.success.contentType === 'video' ? [{ name: 'range', in: 'header', required: false, description: 'Satu rentang byte, misalnya bytes=0- atau bytes=-1000, untuk lompat waktu video.', schema: { type: 'string' } }] : []),
  ]
  if (!route.handler.query) return [...pathParams, ...headerParams]
  const query = jsonSchema(route.handler.query, 'input') as { properties?: Record<string, unknown>; required?: string[] }
  const queryParams = Object.entries(query.properties ?? {}).map(([name, schema]) => ({
    name,
    in: 'query',
    required: (query.required ?? []).includes(name),
    schema,
  }))
  return [...pathParams, ...headerParams, ...queryParams]
}

const responses = (route: ApiRoute): Record<string, unknown> => {
  const { success } = route.handler.doc
  const result: Record<string, unknown> = {}
  if (success.status === 204) result['204'] = { description: 'Berhasil, tanpa isi.' }
  else if (success.contentType === 'text/csv') result[String(success.status)] = { description: 'Berhasil.', content: { 'text/csv': { schema: { type: 'string' } } } }
  else if (success.contentType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    result[String(success.status)] = { description: 'Berhasil.', content: { [success.contentType]: { schema: { type: 'string', format: 'binary' } } } }
  else if (success.contentType === 'file')
    result[String(success.status)] = { description: 'Berhasil.', content: Object.fromEntries(['application/pdf', 'image/jpeg', 'image/png'].map(type => [type, { schema: { type: 'string', format: 'binary' } }])) }
  else if (success.contentType === 'video') {
    const video = Object.fromEntries(['video/mp4', 'video/webm'].map(type => [type, { schema: { type: 'string', format: 'binary' } }]))
    result['200'] = { description: 'Berhasil, seluruh isi file.', content: video }
    result['206'] = { description: 'Sebagian isi sesuai header Range, dengan Content-Range.', content: video }
    result['416'] = { description: 'Rentang di luar ukuran file; Content-Range berisi bytes */ukuran.' }
  }
  else result[String(success.status)] = { description: 'Berhasil.', content: { 'application/json': { schema: success.schema ? jsonSchema(success.schema, 'output') : {} } } }
  const byStatus = new Map<number, ErrorCode[]>()
  for (const code of routeErrors(route)) byStatus.set(ERROR_STATUS[code], [...(byStatus.get(ERROR_STATUS[code]) ?? []), code])
  for (const [status, codes] of [...byStatus.entries()].sort(([a], [b]) => a - b)) {
    result[String(status)] = {
      description: `Kode galat: ${codes.join(', ')}.`,
      ...(status === 429 ? { headers: { 'Retry-After': { description: 'Detik sampai boleh mencoba lagi.', schema: { type: 'integer' } } } } : {}),
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
    }
  }
  return result
}

export const buildOpenApi = (routes: ApiRoute[]): Record<string, unknown> => {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const route of routes) {
    const { access, doc } = route.handler
    const stepUp = stepUpOf(route)
    const bodyDoc = requestBody(route)
    const params = parameters(route)
    paths[route.path] ??= {}
    paths[route.path]![route.method.toLowerCase()] = {
      tags: [doc.tag],
      summary: doc.summary,
      description: [doc.description, accessText(access), stepUp ? STEP_UP_TEXT[stepUp] : undefined].filter(Boolean).join('\n\n'),
      operationId: operationId(route),
      security: access.kind === 'public' ? [] : [{ sessionCookie: [] }],
      ...(params.length ? { parameters: params } : {}),
      ...(bodyDoc ? { requestBody: bodyDoc } : {}),
      responses: responses(route),
      'x-bluecore-access': access,
      ...(stepUp ? { 'x-bluecore-step-up': stepUp } : {}),
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Bluecore Warehouse API', version: '1.0.0', description: DESCRIPTION },
    tags: TAGS,
    paths,
    components: {
      securitySchemes: {
        sessionCookie: { type: 'apiKey', in: 'cookie', name: 'bc_session', description: 'Cookie sesi dari POST /api/v1/auth/login.' },
      },
      schemas: { Error: jsonSchema(errorResponse, 'output') },
    },
  }
}

const RESERVED_WORDS = new Set(['true', 'false', 'null', 'yes', 'no', 'on', 'off', 'y', 'n', '~'])
const PLAIN_KEY = /^[A-Za-z_$][A-Za-z0-9_$.-]*$/

const yamlKey = (key: string): string => (PLAIN_KEY.test(key) && !RESERVED_WORDS.has(key.toLowerCase()) ? key : JSON.stringify(key))

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const inlineYaml = (value: unknown): string | null => {
  if (value === null) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value) && value.length === 0) return '[]'
  if (isRecord(value) && Object.values(value).every(item => item === undefined)) return '{}'
  return null
}

const yamlLines = (value: unknown, indent: number): string[] => {
  const pad = '  '.repeat(indent)
  if (Array.isArray(value)) {
    return value.flatMap(item => {
      const inline = inlineYaml(item)
      if (inline !== null) return [`${pad}- ${inline}`]
      const [first = '', ...rest] = yamlLines(item, indent + 1)
      return [`${pad}- ${first.trimStart()}`, ...rest]
    })
  }
  if (isRecord(value)) {
    return Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .flatMap(([key, item]) => {
        const inline = inlineYaml(item)
        return inline !== null ? [`${pad}${yamlKey(key)}: ${inline}`] : [`${pad}${yamlKey(key)}:`, ...yamlLines(item, indent + 1)]
      })
  }
  throw new Error(`Nilai ${String(value)} tidak bisa ditulis ke YAML.`)
}

export const toYaml = (value: unknown): string => `${yamlLines(value, 0).join('\n')}\n`
