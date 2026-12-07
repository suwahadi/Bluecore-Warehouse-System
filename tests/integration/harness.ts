import { after, before, beforeEach } from 'node:test'
import { rm } from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import type { AccountStatus } from '@/domain/account'
import type { Role } from '@/domain/roles'
import { config } from '@/server/config'
import { migrateDatabase, setupDatabase, truncateAll } from '@/server/db/admin'
import { closeDb, db } from '@/server/db/client'
import { auditEvents, producers, users } from '@/server/db/schema'
import { SESSION_COOKIE } from '@/server/sessions'
import { hashPassword, newId } from '@/server/security'
import type { RouteHandler } from '@/server/http'
import { testEvidenceRoot } from '../support/evidence-root'

export const TEST_PASSWORD = 'uji-rahasia-2026'

const adminUrl = () => {
  const value = process.env.DATABASE_ADMIN_URL
  if (!value) throw new Error('DATABASE_ADMIN_URL belum diisi di .env.test')
  return value
}

let testPasswordHash: Promise<string> | undefined

const clearEvidenceFolder = async (): Promise<void> => {
  for (const folder of [testEvidenceRoot(config().suratJalanDir), testEvidenceRoot(config().recordingDir, 'RECORDING_DIR')]) {
    if (folder) await rm(folder, { recursive: true, force: true })
  }
}

export const useTestDatabase = (): void => {
  before(async () => {
    if (!config().databaseUrl.includes('_test')) throw new Error('Tes integrasi hanya boleh memakai database berakhiran _test.')
    testEvidenceRoot(config().suratJalanDir)
    testEvidenceRoot(config().recordingDir, 'RECORDING_DIR')
    await setupDatabase(adminUrl(), config().databaseUrl)
    await migrateDatabase(adminUrl(), config().databaseUrl)
  })
  beforeEach(async () => {
    await truncateAll(adminUrl(), config().databaseUrl)
    await clearEvidenceFolder()
  })
  after(async () => {
    await clearEvidenceFolder()
    await closeDb()
  })
}

export const createProducer = async (code: string, name: string, status: 'active' | 'inactive' = 'active', options: { manufacturerNo?: number } = {}): Promise<string> => {
  const id = newId()
  const now = new Date()
  await db().insert(producers).values({ id, code, name, status, manufacturerNo: options.manufacturerNo ?? null, createdAt: now, updatedAt: now })
  return id
}

export const usernameFor = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')

type AccountOptions = {
  producerId?: string | null
  status?: AccountStatus
  password?: string
  mustChangePassword?: boolean
  username?: string
  stationId?: string
}

export const createAccount = async (role: Role, name: string, options: AccountOptions = {}) => {
  const id = newId()
  const now = new Date()
  const username = options.username ?? usernameFor(name)
  testPasswordHash ??= hashPassword(TEST_PASSWORD)
  const passwordHash = options.password ? await hashPassword(options.password) : await testPasswordHash
  await db()
    .insert(users)
    .values({
      id,
      name,
      username,
      role,
      producerId: options.producerId ?? null,
      defaultStationId: options.stationId ?? null,
      status: options.status ?? 'active',
      passwordHash,
      mustChangePassword: options.mustChangePassword ?? false,
      passwordChangedAt: now,
      createdAt: now,
      updatedAt: now,
    })
  return { id, username, producerId: options.producerId ?? null }
}

type CallOptions = {
  method?: string
  path?: string
  body?: unknown
  rawBody?: string
  upload?: { name: string; bytes: Uint8Array }
  stream?: { bytes: Uint8Array; declared?: number; breakAfter?: number }
  headers?: Record<string, string>
  form?: FormData
  cookie?: string
  origin?: string | null
  contentType?: string
  params?: Record<string, string>
  query?: Record<string, string>
  forwardedFor?: string
}

const STREAM_CHUNK = 512

const streamOf = (bytes: Uint8Array, breakAfter?: number): ReadableStream<Uint8Array> => {
  let offset = 0
  return new ReadableStream({
    pull(controller) {
      if (breakAfter !== undefined && offset >= breakAfter) return controller.error(new Error('Sambungan terputus saat mengunggah.'))
      if (offset >= bytes.byteLength) return controller.close()
      const end = Math.min(bytes.byteLength, offset + STREAM_CHUNK, breakAfter ?? Number.POSITIVE_INFINITY)
      controller.enqueue(bytes.slice(offset, end))
      offset = end
    },
  })
}

export const call = async (handler: RouteHandler, options: CallOptions = {}): Promise<Response> => {
  const method = options.method ?? 'GET'
  const url = new URL(options.path ?? '/api/v1/test', config().appOrigin)
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value)
  const headers = new Headers({ 'user-agent': 'integration-test', 'x-forwarded-for': options.forwardedFor ?? '10.0.0.5' })
  if (options.origin !== null) headers.set('origin', options.origin ?? config().appOrigin)
  if (options.cookie) headers.set('cookie', `${SESSION_COOKIE}=${options.cookie}`)
  for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value)
  if (options.upload) {
    headers.set('content-type', options.contentType ?? 'application/octet-stream')
    headers.set('x-file-name', encodeURIComponent(options.upload.name))
  }
  if (options.stream) {
    headers.set('content-type', options.contentType ?? 'application/octet-stream')
    headers.set('content-length', String(options.stream.declared ?? options.stream.bytes.byteLength))
    const request = new Request(url, { method, headers, body: streamOf(options.stream.bytes, options.stream.breakAfter), duplex: 'half' } as RequestInit)
    return handler(request, options.params ? { params: Promise.resolve(options.params) } : {})
  }
  const body = options.form ?? (options.upload ? new Uint8Array(options.upload.bytes) : (options.rawBody ?? (options.body === undefined ? undefined : JSON.stringify(options.body))))
  if (body !== undefined && !options.upload && !options.form) headers.set('content-type', options.contentType ?? 'application/json')
  const request = new Request(url, { method, headers, body })
  return handler(request, options.params ? { params: Promise.resolve(options.params) } : {})
}

export const sessionTokenFrom = (response: Response): string => {
  const cookie = response.headers.get('set-cookie') ?? ''
  const match = new RegExp(`${SESSION_COOKIE}=([^;]+)`).exec(cookie)
  if (!match?.[1]) throw new Error(`Cookie sesi tidak ada. Status ${response.status}: ${cookie}`)
  return decodeURIComponent(match[1])
}

export const auditCount = async (action?: string): Promise<number> => {
  const rows = action ? await db().select({ id: auditEvents.id }).from(auditEvents).where(eq(auditEvents.action, action)) : await db().select({ id: auditEvents.id }).from(auditEvents)
  return rows.length
}

export const errorCode = async (response: Response): Promise<string | undefined> => {
  const data = (await response.clone().json().catch(() => null)) as { error?: { code?: string } } | null
  return data?.error?.code
}

export const errorMessage = async (response: Response): Promise<string | undefined> => {
  const data = (await response.clone().json().catch(() => null)) as { error?: { message?: string } } | null
  return data?.error?.message
}
