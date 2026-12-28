import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { cartons, recordings } from '@/server/db/schema'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { openCarton } from '@/server/services/packing-service'
import { deletePurchaseOrder, listPurchaseOrders, rejectPurchaseOrder } from '@/server/services/po-service'
import { latestRecordingOfCarton, listRecordings, recordingDetail } from '@/server/services/recording-archive-service'
import { playRecording } from '@/server/services/recording-play-service'
import { purgeExpiredRecordings } from '@/server/services/recording-retention-service'
import { pendingUploads, uploadRecording } from '@/server/services/recording-upload-service'
import { teamReportPage } from '@/server/services/report-service'
import { diskRecordingStore } from '@/server/storage/recordings'
import type { AuthContext } from '@/server/sessions'
import { PACKING_NOW as NOW, packingSetup, packOne } from '../support/packing'
import { masterPoFile } from '../support/source-files'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000048', ip: '10.0.0.48', userAgent: 'integration-test' }
const AFTER_100_DAYS = new Date(NOW.getTime() + 100 * 24 * 60 * 60 * 1000)
const VIDEO = new Uint8Array(2048).fill(5)
const VIDEO_SHA = createHash('sha256').update(VIDEO).digest('hex')

const packedSetup = async () => {
  const setup = await packingSetup()
  const carton = await packOne(setup.staff, setup.printed[0]!)
  await db().update(recordings).set({ sha256: VIDEO_SHA }).where(eq(recordings.cartonId, carton.id))
  const [row] = await db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, carton.id))
  assert.ok(row)
  const root = await mkdtemp(path.join(tmpdir(), 'bluecore-rekaman-'))
  const store = diskRecordingStore(root)
  const upload = (now: Date) => uploadRecording(setup.staff, row.id, { body: new Blob([VIDEO]).stream(), bytes: VIDEO.byteLength }, meta, now, store)
  const clean = () => rm(root, { recursive: true, force: true })
  return { ...setup, recordingId: row.id, store, upload, clean }
}

const poNow = async (ctx: AuthContext, number: string) => {
  const po = (await listPurchaseOrders(ctx, NOW)).find(item => item.number === number)
  assert.ok(po)
  return po
}

const reject = async (ctx: AuthContext, number: string) => {
  const po = await poNow(ctx, number)
  await rejectPurchaseOrder(ctx, po.id, { issue: po.issue, reason: 'barang ditarik', issued: '2026-11-18', deadline: '2026-12-10', product: null }, meta, NOW)
}

const remove = async (ctx: AuthContext, number: string) => deletePurchaseOrder(ctx, (await poNow(ctx, number)).id, { reason: 'salah unggah' }, meta, NOW)

const reimport = async (ctx: AuthContext) => {
  const review = await startImport(ctx, 'po', masterPoFile())
  await applyImport(ctx, 'po', review.id, { note: null, includeDeleted: true }, meta)
}

test('PO aktif: videonya tetap terhapus setelah 90 hari', async () => {
  const { store, upload, clean } = await packedSetup()
  await upload(NOW)
  assert.deepEqual(await purgeExpiredRecordings(store, AFTER_100_DAYS), { purged: 1 })
  await clean()
})

test('PO di-reject: video melewati penghapusan 90 hari dan tetap bisa diputar', async () => {
  const { superadminCtx, admin, po, store, upload, recordingId, clean } = await packedSetup()
  await upload(NOW)
  await reject(superadminCtx, po.number)
  assert.deepEqual(await purgeExpiredRecordings(store, AFTER_100_DAYS), { purged: 0 })
  assert.equal(await store.size((await db().select({ key: recordings.storageKey }).from(recordings).where(eq(recordings.id, recordingId)))[0]!.key!), VIDEO.byteLength)
  assert.ok((await playRecording(admin, recordingId, meta, AFTER_100_DAYS, store)).url)
  await clean()
})

test('PO dihapus: video tersimpan; setelah PO dipulihkan kembali mengikuti 90 hari', async () => {
  const { superadminCtx, po, store, upload, clean } = await packedSetup()
  await upload(NOW)
  await remove(superadminCtx, po.number)
  assert.deepEqual(await purgeExpiredRecordings(store, AFTER_100_DAYS), { purged: 0 })
  await reimport(superadminCtx)
  assert.deepEqual(await purgeExpiredRecordings(store, AFTER_100_DAYS), { purged: 1 })
  await clean()
})

test('video yang masih mengantre saat PO di-reject tetap bisa diunggah dan diputar, juga setelah 90 hari', async () => {
  const { superadminCtx, admin, staff, po, upload, recordingId, store, clean } = await packedSetup()
  await reject(superadminCtx, po.number)
  assert.deepEqual((await pendingUploads(staff, AFTER_100_DAYS)).map(item => item.id), [recordingId])
  const [waiting] = (await listRecordings(admin, {}, AFTER_100_DAYS)).items
  assert.deepEqual([waiting?.status, waiting?.issue, waiting?.rejected], ['menunggu', 1, { reason: 'barang ditarik', at: NOW.toISOString() }])
  assert.deepEqual(await upload(AFTER_100_DAYS), { uploaded: true })
  assert.equal((await recordingDetail(admin, recordingId, AFTER_100_DAYS)).status, 'tersimpan')
  assert.ok((await playRecording(admin, recordingId, meta, AFTER_100_DAYS, store)).url)
  await clean()
})

test('video PO aktif yang mengantre lebih dari 90 hari tetap ditolak', async () => {
  const { staff, upload, clean } = await packedSetup()
  assert.deepEqual(await pendingUploads(staff, AFTER_100_DAYS), [])
  await assert.rejects(upload(AFTER_100_DAYS), /Masa simpan rekaman ini sudah lewat 90 hari/)
  await clean()
})

test('PO dihapus tidak ada di Arsip Video dan Laporan Tim; PO di-reject tetap dihitung', async () => {
  const { superadminCtx, admin, po, printed, recordingId, clean } = await packedSetup()
  const seen = async () => {
    const page = await listRecordings(admin, {}, NOW)
    return [page.total, page.items.length, page.counts.semua, page.options.packers.length, page.options.stations.length, (await teamReportPage(admin, 'all', NOW)).report.totals.cartons]
  }
  assert.deepEqual(await seen(), [1, 1, 1, 1, 1, 1])
  await remove(superadminCtx, po.number)
  assert.deepEqual(await seen(), [0, 0, 0, 0, 0, 0])
  assert.equal(await latestRecordingOfCarton(admin, printed[0]!.code), null)
  await assert.rejects(recordingDetail(admin, recordingId, NOW), { message: 'Rekaman tidak ditemukan.' })
  await assert.rejects(playRecording(admin, recordingId, meta, NOW), { message: 'Rekaman tidak ditemukan.' })
  await reimport(superadminCtx)
  assert.deepEqual(await seen(), [1, 1, 1, 1, 1, 1])
  await reject(superadminCtx, po.number)
  assert.deepEqual(await seen(), [1, 1, 1, 1, 1, 1])
  await clean()
})

test('dihapus, dipulihkan, lalu di-reject: dianggap di-reject', async () => {
  const { superadminCtx, admin, staff, po, printed, store, upload, clean } = await packedSetup()
  await upload(NOW)
  await remove(superadminCtx, po.number)
  await reimport(superadminCtx)
  await reject(superadminCtx, po.number)
  await assert.rejects(openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW), /sudah di-reject/)
  const { items } = await listRecordings(admin, {}, NOW)
  assert.deepEqual(items.map(item => item.rejected?.reason), ['barang ditarik'])
  assert.deepEqual(await purgeExpiredRecordings(store, AFTER_100_DAYS), { purged: 0 })
  await clean()
})

test('PO di-reject lalu dihapus: video terbitan yang di-reject tetap tampil', async () => {
  const { superadminCtx, admin, po, clean } = await packedSetup()
  await reject(superadminCtx, po.number)
  await remove(superadminCtx, po.number)
  assert.equal((await listRecordings(admin, {}, NOW)).total, 1)
  assert.equal((await teamReportPage(admin, 'all', NOW)).report.totals.cartons, 1)
  assert.deepEqual((await db().select({ status: cartons.status }).from(cartons).where(eq(cartons.index, 1))).map(row => row.status), ['ditarik'])
  await clean()
})
