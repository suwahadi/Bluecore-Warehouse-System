import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { and, asc, eq, gte, isNotNull, isNull, lte, or, sql } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { legacyRecordingPath } from '@/domain/packing/recording'
import { canUpload, PENDING_UPLOAD_LIMIT, RECORDING_MAX_BYTES, recordingKey, recordingStatus, retentionCutoff } from '@/domain/recordings/rules'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { cartons, productionJobs, recordings } from '../db/schema'
import type { StreamedBody } from '../http'
import type { AuthContext } from '../sessions'
import { recordingStore, type RecordingStore } from '../storage/recordings'

export const RETENTION_PASSED_MESSAGE = 'Masa simpan rekaman ini sudah lewat 90 hari. Tandai Legal hold dulu bila videonya masih dibutuhkan.'
export const RECORDING_MISMATCH_MESSAGE = 'File rekaman tidak sama dengan catatan saat kardus ditutup.'

const mismatch = (): AppError => new AppError('VALIDATION_FAILED', { message: RECORDING_MISMATCH_MESSAGE })

const discard = (body: ReadableStream<Uint8Array>): Promise<void> => body.pipeTo(new WritableStream())

const verifying = (expected: { bytes: number; sha256: string }, onMismatch: () => void): TransformStream<Uint8Array, Uint8Array> => {
  const hash = createHash('sha256')
  let seen = 0
  let held: Uint8Array | null = null
  return new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength
      hash.update(chunk)
      if (held) controller.enqueue(held)
      held = chunk
    },
    flush(controller) {
      if (seen === expected.bytes && hash.digest('hex') === expected.sha256) {
        if (held) controller.enqueue(held)
        return
      }
      onMismatch()
      controller.error(mismatch())
    },
  })
}

const ownRecording = async (ctx: AuthContext, id: string) => {
  if (!ctx.producer) throw new AppError('NOT_FOUND')
  const [row] = await db()
    .select({ id: recordings.id, storageKey: recordings.storageKey, purgedAt: recordings.purgedAt, bytes: recordings.bytes, sha256: recordings.sha256, startedAt: recordings.startedAt, heldAt: recordings.heldAt, container: recordings.container, jobActive: productionJobs.active })
    .from(recordings)
    .innerJoin(productionJobs, eq(productionJobs.id, recordings.jobId))
    .where(and(eq(recordings.id, id), eq(recordings.producerId, ctx.producer.id)))
  if (!row || row.purgedAt) throw new AppError('NOT_FOUND')
  return { ...row, kept: !row.jobActive, producerCode: ctx.producer.code }
}

export const uploadRecording = async (ctx: AuthContext, id: string, stream: StreamedBody, meta: RequestMeta, now = new Date(), store: RecordingStore = recordingStore()): Promise<{ uploaded: boolean }> => {
  const row = await ownRecording(ctx, id)
  const refuse = async (error: AppError): Promise<never> => {
    await discard(stream.body)
    throw error
  }
  if (row.storageKey) {
    await discard(stream.body)
    return { uploaded: false }
  }
  if (!canUpload(row, now)) return refuse(recordingStatus(row, now) === 'tidak-diunggah' ? new AppError('VALIDATION_FAILED', { message: RETENTION_PASSED_MESSAGE }) : mismatch())
  if (stream.bytes !== row.bytes) return refuse(mismatch())
  const key = recordingKey(row.producerCode, row.id, row.startedAt, row.container)
  let contentDiffers = false
  const verified = stream.body.pipeThrough(verifying(row, () => (contentDiffers = true)))
  try {
    await store.put(key, Readable.fromWeb(verified as NodeReadableStream<Uint8Array>), row.bytes)
  } catch (error) {
    throw contentDiffers ? mismatch() : error
  }
  if (contentDiffers) throw mismatch()
  await db().transaction(async tx => {
    const [result] = await tx.update(recordings).set({ storageKey: key, uploadedAt: now, uploadedBy: ctx.userId }).where(and(eq(recordings.id, row.id), isNull(recordings.storageKey)))
    if (result.affectedRows === 0) return
    await recordAudit(tx, meta, { action: 'recording.uploaded', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'recording', targetId: row.id, after: { storageKey: key, bytes: row.bytes } }, now)
  })
  return { uploaded: true }
}

const stationFirst = (stationCode: string | null) => sql`case when ${recordings.station} = ${stationCode ?? ''} then 0 when ${recordings.station} is null then 1 else 2 end`

export const pendingUploads = async (ctx: AuthContext, now = new Date()): Promise<Array<{ id: string; path: string; bytes: number }>> => {
  if (!ctx.producer) return []
  const rows = await db()
    .select({ id: recordings.id, bytes: recordings.bytes, startedAt: recordings.startedAt, container: recordings.container, path: recordings.path, code: cartons.code })
    .from(recordings)
    .innerJoin(cartons, eq(cartons.id, recordings.cartonId))
    .innerJoin(productionJobs, eq(productionJobs.id, recordings.jobId))
    .where(
      and(
        eq(recordings.producerId, ctx.producer.id),
        isNull(recordings.storageKey),
        isNull(recordings.purgedAt),
        lte(recordings.bytes, RECORDING_MAX_BYTES),
        or(gte(recordings.startedAt, retentionCutoff(now)), isNotNull(recordings.heldAt), isNull(productionJobs.active)),
      ),
    )
    .orderBy(stationFirst(ctx.stationCode), asc(recordings.startedAt), asc(recordings.id))
    .limit(PENDING_UPLOAD_LIMIT)
  return rows.map(row => ({ id: row.id, path: row.path ?? legacyRecordingPath(row.code, row.id, row.startedAt, row.container), bytes: row.bytes }))
}
