import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { eq } from 'drizzle-orm'
import { recordingKey } from '@/domain/recordings/rules'
import { db } from '@/server/db/client'
import { auditEvents, recordings } from '@/server/db/schema'
import { newId } from '@/server/security'
import { copyRecordings, purgeExpiredRecordings } from '@/server/services/recording-retention-service'
import { diskRecordingStore, type RecordingStore } from '@/server/storage/recordings'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { packOne, packingSetup } from '../support/packing'
import { fakeS3 } from '../support/fake-s3'
import { auditCount, useTestDatabase } from './harness'

useTestDatabase()

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = new Date()
const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * DAY_MS)
const VIDEO = new Uint8Array(2048).fill(9)
const VIDEO_SHA = createHash('sha256').update(VIDEO).digest('hex')

type Overrides = { startedAt: Date; uploaded?: boolean; heldAt?: Date | null; purgedAt?: Date | null }

const tempStore = async (): Promise<{ store: RecordingStore; root: string }> => {
  const root = await mkdtemp(path.join(tmpdir(), 'bluecore-rekaman-'))
  return { store: diskRecordingStore(root), root }
}

const recordingRows = async () => {
  const setup = await packingSetup()
  const carton = await packOne(setup.staff, setup.printed[0]!, daysAgo(1))
  const [source] = await db().select().from(recordings).where(eq(recordings.cartonId, carton.id))
  assert.ok(source)
  await db().delete(recordings).where(eq(recordings.id, source.id))
  const add = async (store: RecordingStore, overrides: Overrides, content: Uint8Array = VIDEO): Promise<string> => {
    const id = newId()
    const storageKey = overrides.uploaded === false ? null : recordingKey('CNTG', id, overrides.startedAt)
    await db()
      .insert(recordings)
      .values({ ...source, id, sha256: VIDEO_SHA, bytes: VIDEO.byteLength, startedAt: overrides.startedAt, storageKey, uploadedAt: storageKey ? overrides.startedAt : null, heldAt: overrides.heldAt ?? null, heldRole: overrides.heldAt ? 'admin' : null, purgedAt: overrides.purgedAt ?? null })
    if (storageKey) await store.put(storageKey, Readable.from([content]), content.byteLength)
    return id
  }
  return { add }
}

const stateOf = async (id: string) => {
  const [row] = await db().select({ storageKey: recordings.storageKey, purgedAt: recordings.purgedAt }).from(recordings).where(eq(recordings.id, id))
  assert.ok(row)
  return row
}

test('pembersihan hanya menghapus video terunggah yang lewat 90 hari tanpa hold', async () => {
  const { store, root } = await tempStore()
  const { add } = await recordingRows()
  const expired = await add(store, { startedAt: daysAgo(91) })
  const held = await add(store, { startedAt: daysAgo(91), heldAt: daysAgo(5) })
  const recent = await add(store, { startedAt: daysAgo(10) })
  const neverUploaded = await add(store, { startedAt: daysAgo(91), uploaded: false })
  const alreadyPurged = await add(store, { startedAt: daysAgo(120), purgedAt: daysAgo(20) })
  assert.deepEqual(await purgeExpiredRecordings(store, NOW, 2), { purged: 1 })
  const expiredRow = await stateOf(expired)
  assert.equal(expiredRow.purgedAt?.getTime(), NOW.getTime())
  assert.equal(await store.size(expiredRow.storageKey!), null)
  for (const id of [held, recent]) {
    const row = await stateOf(id)
    assert.equal(row.purgedAt, null)
    assert.equal(await store.size(row.storageKey!), VIDEO.byteLength)
  }
  assert.equal((await stateOf(neverUploaded)).purgedAt, null)
  assert.equal((await stateOf(alreadyPurged)).purgedAt?.getTime(), daysAgo(20).getTime())
  assert.equal(await auditCount('recording.purged'), 1)
  const [audit] = await db().select({ actor: auditEvents.actorUserId, targetId: auditEvents.targetId, ip: auditEvents.ip, userAgent: auditEvents.userAgent }).from(auditEvents).where(eq(auditEvents.action, 'recording.purged'))
  assert.deepEqual(audit, { actor: null, targetId: expired, ip: 'system', userAgent: 'recordings:purge' })
  await rm(root, { recursive: true, force: true })
})

test('pembersihan diulang tidak menghapus dua kali dan objek yang hilang tetap ditandai', async () => {
  const { store, root } = await tempStore()
  const { add } = await recordingRows()
  const first = await add(store, { startedAt: daysAgo(95) })
  const missing = await add(store, { startedAt: daysAgo(93) })
  await store.remove((await stateOf(missing)).storageKey!)
  assert.deepEqual(await purgeExpiredRecordings(store, NOW), { purged: 2 })
  assert.notEqual((await stateOf(first)).purgedAt, null)
  assert.notEqual((await stateOf(missing)).purgedAt, null)
  assert.deepEqual(await purgeExpiredRecordings(store, NOW), { purged: 0 })
  assert.equal(await auditCount('recording.purged'), 2)
  await rm(root, { recursive: true, force: true })
})

test('salin ke store lain: disalin, dilewati bila sudah ada, dan yang tidak cocok dilaporkan', async () => {
  const { store: from, root } = await tempStore()
  const fake = fakeS3()
  const to = s3RecordingStore({ endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'direct' }, { requestHandler: fake.handler })
  const { add } = await recordingRows()
  const fresh = await add(from, { startedAt: daysAgo(3) })
  const present = await add(from, { startedAt: daysAgo(4) })
  await to.put((await stateOf(present)).storageKey!, Readable.from([VIDEO]), VIDEO.byteLength)
  const corrupted = await add(from, { startedAt: daysAgo(5) }, new Uint8Array(2048).fill(1))
  await add(from, { startedAt: daysAgo(120), purgedAt: daysAgo(20) })
  await add(from, { startedAt: daysAgo(2), uploaded: false })
  const putsBefore = fake.requests.filter(request => request.startsWith('PUT')).length
  assert.deepEqual(await copyRecordings(from, to), { copied: 1, skipped: 1, mismatched: [corrupted] })
  assert.deepEqual([...(fake.objects.get(`bucket/rekaman/${(await stateOf(fresh)).storageKey}`) ?? [])], [...VIDEO])
  assert.equal(fake.objects.has(`bucket/rekaman/${(await stateOf(corrupted)).storageKey}`), false)
  assert.equal(fake.requests.filter(request => request.startsWith('PUT')).length - putsBefore, 2)
  assert.deepEqual(await copyRecordings(from, to), { copied: 0, skipped: 2, mismatched: [corrupted] })
  await rm(root, { recursive: true, force: true })
})

test('salinan video melaporkan file disk yang panjangnya beda dan tetap menyalin sisanya', { timeout: 30_000 }, async () => {
  const { store: from, root } = await tempStore()
  const fake = fakeS3()
  const to = s3RecordingStore({ endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'direct' }, { requestHandler: fake.handler })
  const { add } = await recordingRows()
  const truncated = await add(from, { startedAt: daysAgo(3) }, VIDEO.slice(0, 100))
  const intact = await add(from, { startedAt: daysAgo(4) })
  assert.deepEqual(await copyRecordings(from, to), { copied: 1, skipped: 0, mismatched: [truncated] })
  assert.deepEqual([...(fake.objects.get(`bucket/rekaman/${(await stateOf(intact)).storageKey}`) ?? [])], [...VIDEO])
  assert.equal(fake.objects.has(`bucket/rekaman/${(await stateOf(truncated)).storageKey}`), false)
  await rm(root, { recursive: true, force: true })
})

test('salinan video menimpa objek bucket yang ukurannya beda lalu memverifikasinya', async () => {
  const { store: from, root } = await tempStore()
  const fake = fakeS3()
  const to = s3RecordingStore({ endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'direct' }, { requestHandler: fake.handler })
  const { add } = await recordingRows()
  const partial = await add(from, { startedAt: daysAgo(3) })
  const key = `bucket/rekaman/${(await stateOf(partial)).storageKey}`
  fake.objects.set(key, VIDEO.slice(0, 10))
  assert.deepEqual(await copyRecordings(from, to), { copied: 1, skipped: 0, mismatched: [] })
  assert.deepEqual([...(fake.objects.get(key) ?? [])], [...VIDEO])
  await rm(root, { recursive: true, force: true })
})
