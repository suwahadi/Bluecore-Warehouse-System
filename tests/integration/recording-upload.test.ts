import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { legacyRecordingPath, recordingPath } from '@/domain/packing/recording'
import { RECORDING_MAX_BYTES, recordingKey } from '@/domain/recordings/rules'
import type { RequestMeta } from '@/server/audit'
import { config, type S3Settings } from '@/server/config'
import { db } from '@/server/db/client'
import { recordings } from '@/server/db/schema'
import { PUT as uploadRoute } from '@/app/api/v1/recordings/[id]/file/route'
import { GET as pendingRoute } from '@/app/api/v1/recordings/pending/route'
import { uploadRecording } from '@/server/services/recording-upload-service'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { fakeS3 } from '../support/fake-s3'
import { packOne, packingSetup, staffAt } from '../support/packing'
import { signedIn } from './flows'
import { auditCount, call, createProducer, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const VIDEO = new Uint8Array(2048).fill(7)
const VIDEO_SHA = createHash('sha256').update(VIDEO).digest('hex')
const MISMATCH = 'File rekaman tidak sama dengan catatan saat kardus ditutup.'
const DAY_MS = 24 * 60 * 60 * 1000
const RECENT = new Date(Date.now() - DAY_MS)
const keyOf = (id: string): string => recordingKey('CNTG', id, RECENT)

const packedWithVideo = async (options: { printTo?: number } = {}) => {
  const setup = await packingSetup(options)
  const carton = await packOne(setup.staff, setup.printed[0]!, RECENT)
  await db().update(recordings).set({ sha256: VIDEO_SHA }).where(eq(recordings.cartonId, carton.id))
  const [row] = await db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, carton.id))
  assert.ok(row)
  return { ...setup, recordingId: row.id }
}

const upload = (cookie: string, id: string, stream: { bytes: Uint8Array; declared?: number; breakAfter?: number } = { bytes: VIDEO }) =>
  call(uploadRoute, { method: 'PUT', cookie, params: { id }, stream })

const storedRow = async (id: string) => {
  const [row] = await db().select({ storageKey: recordings.storageKey, uploadedBy: recordings.uploadedBy }).from(recordings).where(eq(recordings.id, id))
  return row
}

const storedFile = (key: string): Promise<Uint8Array | null> => readFile(path.join(config().recordingDir ?? '', key)).then(data => new Uint8Array(data), () => null)

const filesInStore = async (): Promise<string[]> =>
  (await readdir(config().recordingDir ?? '', { recursive: true }).catch(() => [])).map(entry => entry.toString()).filter(entry => entry.endsWith('.webm') || entry.endsWith('.part'))

test('staf mengunggah rekaman kardus yang ditutup dan file tersimpan utuh', async () => {
  const { staff, staffCookie, recordingId } = await packedWithVideo()
  const response = await upload(staffCookie, recordingId)
  assert.equal(response.status, 200, await response.clone().text())
  assert.deepEqual(await response.json(), { uploaded: true })
  const row = await storedRow(recordingId)
  assert.deepEqual(row, { storageKey: keyOf(recordingId), uploadedBy: staff.userId })
  assert.deepEqual(await storedFile(row!.storageKey!), VIDEO)
  assert.equal(await auditCount('recording.uploaded'), 1)
})

test('unggahan ulang rekaman yang sudah tersimpan menjawab 200 tanpa menulis ulang', async () => {
  const { staffCookie, recordingId } = await packedWithVideo()
  assert.equal((await upload(staffCookie, recordingId)).status, 200)
  const again = await upload(staffCookie, recordingId)
  assert.equal(again.status, 200)
  assert.deepEqual(await again.json(), { uploaded: false })
  assert.equal(await auditCount('recording.uploaded'), 1)
})

test('rekaman yang sudah terhapus masa simpan tidak bisa diunggah lagi', async () => {
  const { staffCookie, recordingId } = await packedWithVideo()
  await db().update(recordings).set({ storageKey: keyOf(recordingId), purgedAt: new Date() }).where(eq(recordings.id, recordingId))
  const response = await upload(staffCookie, recordingId)
  assert.equal(response.status, 404)
})

test('isi berbeda dari catatan ditolak dan tidak meninggalkan file', async () => {
  const { staffCookie, recordingId } = await packedWithVideo()
  const response = await upload(staffCookie, recordingId, { bytes: new Uint8Array(2048).fill(8) })
  assert.equal(response.status, 400)
  assert.equal(await errorMessage(response), MISMATCH)
  assert.equal((await storedRow(recordingId))?.storageKey, null)
  assert.deepEqual(await filesInStore(), [])
  const shorter = await upload(staffCookie, recordingId, { bytes: new Uint8Array(1000).fill(7) })
  assert.equal(shorter.status, 400)
  assert.equal(await errorMessage(shorter), MISMATCH)
})

test('unggahan putus di tengah tidak meninggalkan file dan bisa diulang', async () => {
  const { staffCookie, recordingId } = await packedWithVideo()
  const broken = await upload(staffCookie, recordingId, { bytes: VIDEO, breakAfter: 1000 })
  assert.notEqual(broken.status, 200)
  assert.equal((await storedRow(recordingId))?.storageKey, null)
  assert.deepEqual(await filesInStore(), [])
  const retry = await upload(staffCookie, recordingId)
  assert.equal(retry.status, 200)
  assert.deepEqual(await storedFile(keyOf(recordingId)), VIDEO)
})

test('dua unggahan bersamaan sama-sama berhasil dan diaudit sekali', async () => {
  const { staffCookie, recordingId } = await packedWithVideo()
  const responses = await Promise.all([upload(staffCookie, recordingId), upload(staffCookie, recordingId)])
  assert.deepEqual(
    responses.map(response => response.status),
    [200, 200],
  )
  assert.equal(await auditCount('recording.uploaded'), 1)
  assert.deepEqual(await storedFile(keyOf(recordingId)), VIDEO)
  assert.deepEqual(await filesInStore(), [path.normalize(keyOf(recordingId))])
})

test('rekaman lewat 90 hari tanpa hold ditolak, dengan hold diterima', async () => {
  const { staffCookie, recordingId } = await packedWithVideo()
  await db()
    .update(recordings)
    .set({ startedAt: new Date(Date.now() - 91 * DAY_MS) })
    .where(eq(recordings.id, recordingId))
  const refused = await upload(staffCookie, recordingId)
  assert.equal(refused.status, 400)
  assert.equal(await errorMessage(refused), 'Masa simpan rekaman ini sudah lewat 90 hari. Tandai Legal hold dulu bila videonya masih dibutuhkan.')
  await db().update(recordings).set({ heldAt: new Date(), heldRole: 'admin' }).where(eq(recordings.id, recordingId))
  assert.equal((await upload(staffCookie, recordingId)).status, 200)
})

test('Admin atau Staf produsen lain dan Superadmin tidak bisa mengunggah', async () => {
  const { recordingId } = await packedWithVideo()
  const binaId = await createProducer('BINA', 'Bina')
  const binaAdmin = await signedIn('admin', 'Admin Bina', binaId)
  const binaStaff = await staffAt(binaId, 'Staf Bina', 'ST-01')
  const superadmin = await signedIn('superadmin', 'Superadmin Unggah')
  const responses = await Promise.all([upload(binaAdmin.cookie, recordingId), upload(binaStaff.cookie, recordingId), upload(superadmin.cookie, recordingId)])
  assert.deepEqual(await Promise.all(responses.map(errorCode)), ['NOT_FOUND', 'NOT_FOUND', 'FORBIDDEN'])
  assert.equal((await storedRow(recordingId))?.storageKey, null)
})

test('daftar tunggu hanya rekaman produsen sendiri yang masih bisa diunggah, terlama dulu', async () => {
  const { staff, staffCookie, printed, recordingId } = await packedWithVideo({ printTo: 5 })
  const others = []
  for (const sticker of printed.slice(1, 5)) others.push(await packOne(staff, sticker, RECENT))
  const rowOf = async (cartonId: string) => (await db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, cartonId)))[0]!.id
  const [tooLarge, expired, later, earlier] = await Promise.all(others.map(item => rowOf(item.id)))
  assert.equal((await upload(staffCookie, recordingId)).status, 200)
  await db().update(recordings).set({ bytes: RECORDING_MAX_BYTES + 1 }).where(eq(recordings.id, tooLarge!))
  await db().update(recordings).set({ startedAt: new Date(Date.now() - 91 * DAY_MS) }).where(eq(recordings.id, expired!))
  await db().update(recordings).set({ startedAt: new Date(RECENT.getTime() + 60_000) }).where(eq(recordings.id, later!))
  const binaId = await createProducer('BINA', 'Bina')
  const binaStaff = await staffAt(binaId, 'Staf Bina', 'ST-01')
  const response = await call(pendingRoute, { cookie: staffCookie })
  assert.equal(response.status, 200)
  const { items } = (await response.json()) as { items: Array<{ id: string; path: string; bytes: number }> }
  assert.deepEqual(
    items.map(item => item.id),
    [earlier, later],
  )
  assert.equal(items[0]!.path, recordingPath(others[3]!, RECENT, 'webm'))
  assert.equal(items[0]!.bytes, 2048)
  const elsewhere = await call(pendingRoute, { cookie: binaStaff.cookie })
  assert.deepEqual(await elsewhere.json(), { items: [] })
})

const S3_SETTINGS: S3Settings = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'direct' }
const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000071', ip: '10.0.0.7', userAgent: 'integration-test' }

const streamOf = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < bytes.byteLength; offset += 512) controller.enqueue(bytes.slice(offset, offset + 512))
      controller.close()
    },
  })

test('dengan S3, isi rusak berukuran sama ditolak, tidak tersimpan, dan bisa diulang dengan isi benar', async () => {
  const { staff, recordingId } = await packedWithVideo()
  const fake = fakeS3()
  const store = s3RecordingStore(S3_SETTINGS, { requestHandler: fake.handler })
  const corrupt = new Uint8Array(2048).fill(8)
  await assert.rejects(uploadRecording(staff, recordingId, { body: streamOf(corrupt), bytes: 2048 }, meta, new Date(), store), (error: unknown) => error instanceof AppError && error.message === MISMATCH)
  assert.equal((await storedRow(recordingId))?.storageKey, null)
  assert.equal(fake.objects.size, 0)
  assert.equal(await auditCount('recording.uploaded'), 0)
  assert.deepEqual(await uploadRecording(staff, recordingId, { body: streamOf(VIDEO), bytes: 2048 }, meta, new Date(), store), { uploaded: true })
  assert.deepEqual(fake.objects.get(`bucket/rekaman/${keyOf(recordingId)}`), VIDEO)
})

test('daftar tunggu mendahulukan rekaman stasiun sendiri supaya PC lain tidak terhalang', async () => {
  const { cantigaId, printed, recordingId } = await packedWithVideo({ printTo: 2 })
  const second = await staffAt(cantigaId, 'Staf Dua', 'ST-02')
  const own = await packOne(second.ctx, printed[1]!, new Date(RECENT.getTime() + 60_000))
  const [ownRow] = await db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, own.id))
  const firstStation = (await (await call(pendingRoute, { cookie: (await signedIn('staff', 'Staf Tiga', cantigaId)).cookie })).json()) as { items: Array<{ id: string }> }
  assert.deepEqual(
    firstStation.items.map(item => item.id),
    [recordingId, ownRow!.id],
  )
  const response = await call(pendingRoute, { cookie: second.cookie })
  const { items } = (await response.json()) as { items: Array<{ id: string }> }
  assert.deepEqual(
    items.map(item => item.id),
    [ownRow!.id, recordingId],
  )
})

test('rekaman mp4 tercatat container mp4, muncul di daftar pending dan tersimpan dengan ekstensi .mp4', async () => {
  const setup = await packingSetup()
  const carton = await packOne(setup.staff, setup.printed[0]!, RECENT, {}, { container: 'mp4' })
  const legacy = await packOne(setup.staff, setup.printed[1]!, RECENT)
  await db().update(recordings).set({ sha256: VIDEO_SHA }).where(eq(recordings.cartonId, carton.id))
  const rows = await db().select({ id: recordings.id, cartonId: recordings.cartonId, container: recordings.container }).from(recordings)
  const mp4 = rows.find(row => row.cartonId === carton.id)!
  assert.equal(mp4.container, 'mp4')
  assert.equal(rows.find(row => row.cartonId === legacy.id)?.container, 'webm')
  const pending = (await (await call(pendingRoute, { cookie: setup.staffCookie })).json()) as { items: Array<{ id: string; path: string }> }
  assert.equal(pending.items.find(item => item.id === mp4.id)?.path, recordingPath(carton, RECENT, 'mp4'))
  const response = await upload(setup.staffCookie, mp4.id)
  assert.equal(response.status, 200, await response.clone().text())
  const row = await storedRow(mp4.id)
  assert.equal(row?.storageKey, recordingKey('CNTG', mp4.id, RECENT, 'mp4'))
  assert.deepEqual(await storedFile(row!.storageKey!), VIDEO)
})

test('daftar pending memberi nama file persis seperti yang ditulis kios: nama kembar, nama lama, dan rekaman lama tanpa catatan nama', async () => {
  const setup = await packingSetup({ printTo: 3 })
  const twin = await packOne(setup.staff, setup.printed[0]!, RECENT, {}, { container: 'mp4', copy: 2 })
  const oldTab = await packOne(setup.staff, setup.printed[1]!, RECENT, {}, { container: 'mp4', legacy: true })
  const backfilled = await packOne(setup.staff, setup.printed[2]!, RECENT)
  const rowOf = async (cartonId: string) => (await db().select({ id: recordings.id, path: recordings.path }).from(recordings).where(eq(recordings.cartonId, cartonId)))[0]!
  const [twinRow, oldTabRow, backfilledRow] = await Promise.all([twin, oldTab, backfilled].map(carton => rowOf(carton.id)))
  assert.equal(twinRow!.path, recordingPath(twin, RECENT, 'mp4', 2))
  assert.equal(oldTabRow!.path, legacyRecordingPath(oldTab.code, oldTabRow!.id, RECENT, 'mp4'))
  await db().update(recordings).set({ path: null }).where(eq(recordings.id, backfilledRow!.id))
  const { items } = (await (await call(pendingRoute, { cookie: setup.staffCookie })).json()) as { items: Array<{ id: string; path: string }> }
  const pathOf = (id: string) => items.find(item => item.id === id)?.path
  assert.equal(pathOf(twinRow!.id), recordingPath(twin, RECENT, 'mp4', 2))
  assert.equal(pathOf(oldTabRow!.id), legacyRecordingPath(oldTab.code, oldTabRow!.id, RECENT, 'mp4'))
  assert.equal(pathOf(backfilledRow!.id), legacyRecordingPath(backfilled.code, backfilledRow!.id, RECENT, 'webm'))
})
