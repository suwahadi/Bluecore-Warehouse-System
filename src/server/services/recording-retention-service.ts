import { createHash, type Hash } from 'node:crypto'
import { Readable } from 'node:stream'
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, type SQL } from 'drizzle-orm'
import { retentionCutoff } from '@/domain/recordings/rules'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { productionJobs, recordings } from '../db/schema'
import { newId } from '../security'
import type { RecordingStore } from '../storage/recordings'

const COPY_BATCH = 100

const purgeable = (now: Date): SQL | undefined =>
  and(
    isNotNull(recordings.storageKey),
    isNull(recordings.heldAt),
    isNull(recordings.purgedAt),
    lt(recordings.startedAt, retentionCutoff(now)),
    inArray(recordings.jobId, db().select({ id: productionJobs.id }).from(productionJobs).where(eq(productionJobs.active, true))),
  )

const purgeOne = (store: RecordingStore, id: string, now: Date, meta: RequestMeta): Promise<boolean> =>
  db().transaction(async tx => {
    const [row] = await tx
      .select({ storageKey: recordings.storageKey })
      .from(recordings)
      .where(and(eq(recordings.id, id), purgeable(now)))
      .for('update')
    if (!row?.storageKey) return false
    await store.remove(row.storageKey)
    await tx.update(recordings).set({ purgedAt: now }).where(eq(recordings.id, id))
    await recordAudit(tx, meta, { action: 'recording.purged', outcome: 'success', actorUserId: null, targetType: 'recording', targetId: id, before: { storageKey: row.storageKey } }, now)
    return true
  })

export const purgeExpiredRecordings = async (store: RecordingStore, now = new Date(), batchSize = 100): Promise<{ purged: number }> => {
  const meta: RequestMeta = { requestId: newId(), ip: 'system', userAgent: 'recordings:purge' }
  let purged = 0
  for (;;) {
    const batch = await db().select({ id: recordings.id }).from(recordings).where(purgeable(now)).orderBy(asc(recordings.startedAt), asc(recordings.id)).limit(batchSize)
    if (batch.length === 0) return { purged }
    for (const { id } of batch) if (await purgeOne(store, id, now, meta)) purged += 1
  }
}

async function* hashing(source: Readable, hash: Hash, counter: { bytes: number }): AsyncGenerator<Buffer> {
  for await (const chunk of source) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    hash.update(buffer)
    counter.bytes += buffer.byteLength
    yield buffer
  }
}

type CopyRow = { id: string; storageKey: string; bytes: number; sha256: string }

const copyOne = async (from: RecordingStore, to: RecordingStore, row: CopyRow): Promise<'copied' | 'skipped' | 'mismatched'> => {
  if ((await to.size(row.storageKey)) === row.bytes) return 'skipped'
  if ((await from.size(row.storageKey)) !== row.bytes) return 'mismatched'
  const source = await from.open(row.storageKey)
  if (!source) return 'mismatched'
  const hash = createHash('sha256')
  const counter = { bytes: 0 }
  await to.put(row.storageKey, Readable.from(hashing(source, hash, counter)), row.bytes)
  if (counter.bytes === row.bytes && hash.digest('hex') === row.sha256) return 'copied'
  await to.remove(row.storageKey)
  return 'mismatched'
}

export const copyRecordings = async (from: RecordingStore, to: RecordingStore): Promise<{ copied: number; skipped: number; mismatched: string[] }> => {
  const result = { copied: 0, skipped: 0, mismatched: [] as string[] }
  let after = ''
  for (;;) {
    const rows = await db()
      .select({ id: recordings.id, storageKey: recordings.storageKey, bytes: recordings.bytes, sha256: recordings.sha256 })
      .from(recordings)
      .where(and(isNotNull(recordings.storageKey), isNull(recordings.purgedAt), gt(recordings.id, after)))
      .orderBy(asc(recordings.id))
      .limit(COPY_BATCH)
    if (rows.length === 0) return result
    for (const row of rows) {
      if (!row.storageKey) continue
      const outcome = await copyOne(from, to, { ...row, storageKey: row.storageKey })
      if (outcome === 'mismatched') result.mismatched.push(row.id)
      else result[outcome] += 1
    }
    after = rows[rows.length - 1]!.id
  }
}
