import { Readable } from 'node:stream'
import { and, eq, isNotNull, isNull, type SQL } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { parseByteRange, recordingMime, recordingStatus } from '@/domain/recordings/rules'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { recordings } from '../db/schema'
import type { AuthContext } from '../sessions'
import { recordingStore, type RecordingStore } from '../storage/recordings'
import { recordingDetail, recordingInScope, type RecordingDetail } from './recording-archive-service'

const SUPERADMIN_HOLD_MESSAGE = 'Tanda ini dipasang Superadmin dan hanya bisa dilepas Superadmin.'

const videoHeaders = (key: string) => ({ 'content-type': recordingMime(key), 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })

const unavailable = (): AppError => new AppError('VALIDATION_FAILED', { message: 'Video belum tersedia untuk diputar.' })

export const playRecording = async (ctx: AuthContext, id: string, meta: RequestMeta, now = new Date(), store: RecordingStore = recordingStore()): Promise<{ url: string; expiresAt: string }> => {
  const row = await recordingInScope(ctx, id)
  if (recordingStatus(row, now) !== 'tersimpan' || !row.storageKey) throw unavailable()
  const link = await store.playUrl(row.id, row.storageKey, now)
  await recordAudit(db(), meta, { action: 'recording.viewed', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'recording', targetId: row.id }, now)
  return link
}

export const recordingFile = async (ctx: AuthContext, id: string, rangeHeader: string | null, store: RecordingStore = recordingStore()): Promise<Response> => {
  const row = await recordingInScope(ctx, id)
  const missing = new AppError('NOT_FOUND', { message: 'Video belum tersedia untuk diputar.' })
  if (!row.storageKey || row.purgedAt) throw missing
  const total = await store.size(row.storageKey)
  const headers = videoHeaders(row.storageKey)
  if (total === null) throw missing
  const range = parseByteRange(rangeHeader, total)
  if (range === 'unsatisfiable') return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${total}` } })
  const body = await store.open(row.storageKey, range ?? undefined)
  if (!body) throw missing
  const stream = Readable.toWeb(body) as ReadableStream<Uint8Array>
  if (!range) return new Response(stream, { status: 200, headers: { ...headers, 'content-length': String(total) } })
  return new Response(stream, { status: 206, headers: { ...headers, 'content-length': String(range.end - range.start + 1), 'content-range': `bytes ${range.start}-${range.end}/${total}` } })
}

const holderRole = (ctx: AuthContext): 'superadmin' | 'admin' => {
  if (ctx.role === 'superadmin' || ctx.role === 'admin') return ctx.role
  throw new AppError('FORBIDDEN')
}

export const setRecordingHold = async (ctx: AuthContext, id: string, hold: boolean, meta: RequestMeta, now = new Date()): Promise<RecordingDetail> => {
  const role = holderRole(ctx)
  const row = await recordingInScope(ctx, id)
  const audit = { actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'recording', targetId: row.id, outcome: 'success' as const }
  if (hold && !row.heldAt) {
    if (row.purgedAt) throw new AppError('VALIDATION_FAILED', { message: 'Video rekaman ini sudah terhapus karena melewati masa simpan.' })
    await db().transaction(async tx => {
      const [result] = await tx.update(recordings).set({ heldAt: now, heldBy: ctx.userId, heldRole: role }).where(and(eq(recordings.id, row.id), isNull(recordings.heldAt)))
      if (result.affectedRows > 0) await recordAudit(tx, meta, { ...audit, action: 'recording.hold_set', after: { heldBy: ctx.userId, heldRole: role } }, now)
    })
  }
  if (!hold && row.heldAt) {
    if (row.heldRole === 'superadmin' && role !== 'superadmin') throw new AppError('FORBIDDEN', { message: SUPERADMIN_HOLD_MESSAGE })
    const releasable: SQL = role === 'superadmin' ? isNotNull(recordings.heldAt) : eq(recordings.heldRole, 'admin')
    await db().transaction(async tx => {
      const [result] = await tx.update(recordings).set({ heldAt: null, heldBy: null, heldRole: null }).where(and(eq(recordings.id, row.id), releasable))
      if (result.affectedRows > 0) await recordAudit(tx, meta, { ...audit, action: 'recording.hold_released', before: { heldBy: row.heldBy, heldRole: row.heldRole } }, now)
    })
  }
  return recordingDetail(ctx, row.id, now)
}
