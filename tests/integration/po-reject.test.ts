import { test } from 'node:test'
import assert from 'node:assert/strict'
import { and, eq, inArray } from 'drizzle-orm'
import { PUT as lotsRoute } from '@/app/api/v1/purchase-orders/[id]/lots/route'
import { POST as rejectRoute } from '@/app/api/v1/purchase-orders/[id]/reject/route'
import type { RejectInput } from '@/domain/po/order-form'
import type { LotInput } from '@/domain/po/lots'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents, cartons, recordings, productionJobs } from '@/server/db/schema'
import { cancelPacking, openCarton, stationOverview } from '@/server/services/packing-service'
import { adminDashboard } from '@/server/services/overview-service'
import { createPurchaseOrder, deletePurchaseOrder, listPurchaseOrders, purchaseOrderDetail, rejectPurchaseOrder, updatePurchaseOrder } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { requestReprint } from '@/server/services/reprint-service'
import { readyBatches } from '@/server/services/shipment-service'
import type { AuthContext } from '@/server/sessions'
import { cartonStatuses, closuresOf, jobActivity, jobIdOf, requestStatuses } from '../support/issues'
import { PACKING_NOW as NOW, packingSetup, packOne } from '../support/packing'
import { signedIn } from './flows'
import { auditCount, call, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000045', ip: '10.0.0.45', userAgent: 'integration-test' }

const UNPROCESSED = 'PO.002/CNTG/FLEXO/2026'
const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]
const OLD_SCREEN = 'PO ini baru di-reject. Tutup, lalu buka lagi.'

const rejection = (overrides: Partial<RejectInput> & { issue?: number } = {}) => ({ issue: 1, reason: 'barang ditarik', issued: '2026-12-28', deadline: '2027-01-10', product: null, ...overrides })

const poNamed = async (ctx: AuthContext, number: string) => {
  const po = (await listPurchaseOrders(ctx, NOW)).find(item => item.number === number)
  assert.ok(po)
  return po
}

const prepare = async (admin: AuthContext, poId: string, to: number) => {
  await saveLots(admin, poId, ONE_BATCH, meta, NOW)
  await printBatchLabels(admin, poId, { size: 'besar' }, meta, NOW)
  return (await printLabels(admin, poId, { from: 1, to }, meta, NOW)).stickers
}

test('Reject mempertahankan nomor dan memulai terbitan ke-2 yang kosong', async () => {
  const { superadminCtx, admin, po } = await packingSetup()
  const oldJob = await jobIdOf(po.number)
  const item = await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  assert.deepEqual([item.id, item.number, item.issue, item.issued, item.planned, item.deadline, item.qty, item.status], [po.id, po.number, 2, '2026-12-28', '2026-12-28', '2027-01-10', po.qty, 'Baru'])
  assert.deepEqual([(await purchaseOrderDetail(admin, item.id, NOW)).job, await jobActivity(oldJob)], [null, null])
  const [closure] = await closuresOf(po.number)
  assert.deepEqual([closure?.kind, closure?.issue, closure?.reason, closure?.jobId, closure?.total, closure?.order.issued, closure?.closedBy], ['reject', 1, 'barang ditarik', oldJob, 25, po.issued, superadminCtx.userId])
})

test('kardus lama ditarik kecuali Terkirim, dan rekamannya tetap ada', async () => {
  const { superadminCtx, staff, po, printed } = await packingSetup()
  const oldJob = await jobIdOf(po.number)
  await packOne(staff, printed[0]!)
  await packOne(staff, printed[1]!)
  await db().update(cartons).set({ status: 'terkirim' }).where(and(eq(cartons.jobId, oldJob), eq(cartons.index, 1)))
  await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  assert.deepEqual(await cartonStatuses(oldJob), { 1: 'terkirim', 2: 'ditarik', 3: 'ditarik' })
  const kept = await db().select({ id: cartons.id, weight: cartons.weightGrams, by: cartons.closedBy }).from(cartons).where(and(eq(cartons.jobId, oldJob), inArray(cartons.index, [1, 2])))
  assert.deepEqual(kept.map(carton => [carton.weight, carton.by]), [[12550, staff.userId], [12550, staff.userId]])
  assert.equal((await db().select({ id: recordings.id }).from(recordings).where(inArray(recordings.cartonId, kept.map(carton => carton.id)))).length, 2)
})

test('ditolak selama ada kardus dipacking, berhasil sesudah sesi selesai', async () => {
  const { superadminCtx, staff, po, printed } = await packingSetup()
  const opened = await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)
  const reject = () => rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  await assert.rejects(reject(), { message: 'Ada kardus yang sedang dipacking. Tunggu sampai sesi packing selesai, lalu reject lagi. (Kardus 1 di ST-01)' })
  assert.equal((await poNamed(superadminCtx, po.number)).issue, 1)
  await cancelPacking(staff, opened.carton.id, opened.openId, { scanned: 0, lack: false }, meta, NOW)
  assert.equal((await reject()).issue, 2)
})

test('Reject dua kali: terbitan ke-3 dan semua barcode berbeda', async () => {
  const { superadminCtx, admin, po, printed } = await packingSetup()
  const second = await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  const printed2 = await prepare(admin, second.id, 3)
  const third = await rejectPurchaseOrder(superadminCtx, po.id, rejection({ issue: 2, deadline: '2027-01-20' }), meta, NOW)
  const printed3 = await prepare(admin, third.id, 3)
  assert.equal(third.issue, 3)
  const all = [...printed, ...printed2, ...printed3]
  assert.equal(new Set(all.map(sticker => sticker.barcode)).size, 9)
  assert.deepEqual([printed[0]!.code, printed2[0]!.code, printed3[0]!.code], ['CNTG-26-0001-001', 'CNTG-26-0001-001-2', 'CNTG-26-0001-001-3'])
  assert.deepEqual((await closuresOf(po.number)).map(closure => closure.issue), [1, 2])
})

test('pekerjaan tiap terbitan menyimpan nomor terbitannya, dan batch berikutnya bukan pergeseran', async () => {
  const { superadminCtx, admin, po } = await packingSetup()
  await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  await prepare(admin, po.id, 1)
  await rejectPurchaseOrder(superadminCtx, po.id, rejection({ issue: 2 }), meta, NOW)
  await prepare(admin, po.id, 1)
  const jobs = await db().select({ issue: productionJobs.issue, batch: productionJobs.labelBatch, suffix: productionJobs.labelSuffix }).from(productionJobs).where(eq(productionJobs.number, po.number)).orderBy(productionJobs.issue)
  assert.deepEqual(jobs, [{ issue: 1, batch: 1, suffix: 1 }, { issue: 2, batch: 2, suffix: 2 }, { issue: 3, batch: 3, suffix: 3 }])
  assert.equal(await auditCount('po.barcode_shifted'), 0)
})

test('produk dan qty diubah: isi dan total kardus dihitung ulang, nilai lama tersimpan', async () => {
  const { superadminCtx, po } = await packingSetup()
  const item = await rejectPurchaseOrder(superadminCtx, po.id, rejection({ product: { ean13: po.ean13!, qty: 30 } }), meta, NOW)
  assert.deepEqual([item.qty, item.cartons.total], [30, 2])
  const [closure] = await closuresOf(po.number)
  assert.deepEqual([closure?.order.qty, closure?.total], [375, 25])
})

test('layar lama ditolak setelah Reject', async () => {
  const { superadminCtx, admin, adminCookie, po } = await packingSetup()
  await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  const response = await call(lotsRoute, { method: 'PUT', cookie: adminCookie, params: { id: po.id }, body: { lots: ONE_BATCH, issue: 1 } })
  assert.equal(await errorMessage(response), OLD_SCREEN)
  await assert.rejects(printLabels(admin, po.id, { from: 1, to: 3, issue: 1 }, meta, NOW), { message: OLD_SCREEN })
  await assert.rejects(printBatchLabels(admin, po.id, { size: 'besar', issue: 1 }, meta, NOW), { message: OLD_SCREEN })
  await assert.rejects(requestReprint(admin, po.id, { kind: 'batch', reason: 'stiker rusak', issue: 1 }, meta, NOW), { message: OLD_SCREEN })
  await assert.rejects(rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW), { message: OLD_SCREEN })
  const edited = { producerId: po.producer.id, number: po.number, issued: po.issued, planned: '', deadline: '2026-12-30', ean13: po.ean13!, qty: po.qty, issue: 1 }
  await assert.rejects(updatePurchaseOrder(superadminCtx, po.id, edited, 'deadline mundur', meta, NOW), { message: OLD_SCREEN })
  await assert.rejects(deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah unggah', issue: 1 }, meta, NOW), { message: OLD_SCREEN })
  assert.equal((await updatePurchaseOrder(superadminCtx, po.id, { ...edited, issue: 2 }, 'deadline mundur', meta, NOW)).deadline, '2026-12-30')
  assert.equal((await call(lotsRoute, { method: 'PUT', cookie: adminCookie, params: { id: po.id }, body: { lots: ONE_BATCH, issue: 2 } })).status, 200)
})

test('pengajuan cetak ulang lama dibatalkan dan nilai lama serta baru tercatat di audit', async () => {
  const { superadminCtx, admin, po } = await packingSetup()
  const oldJob = await jobIdOf(po.number)
  await requestReprint(admin, po.id, { kind: 'label', from: 2, to: 2, reason: 'label rusak' }, meta, NOW)
  await rejectPurchaseOrder(superadminCtx, po.id, rejection({ product: { ean13: po.ean13!, qty: 30 } }), meta, NOW)
  assert.deepEqual(await requestStatuses(oldJob), ['label batal'])
  assert.equal(await auditCount('po.rejected'), 1)
  const [event] = await db().select().from(auditEvents).where(eq(auditEvents.action, 'po.rejected'))
  const { product, variant } = po
  assert.deepEqual(event?.before, { number: po.number, issue: 1, planned: po.planned, issued: po.issued, deadline: po.deadline, product, variant, qty: 375, total: 25 })
  assert.deepEqual(event?.after, { number: po.number, issue: 2, planned: '2026-12-28', issued: '2026-12-28', deadline: '2027-01-10', product, variant, qty: 30, total: 2 })
  assert.equal(event?.reason, 'barang ditarik')
})

test('PO belum diproses bisa di-reject dan penutupannya tanpa pekerjaan', async () => {
  const { superadminCtx } = await packingSetup()
  const fresh = await poNamed(superadminCtx, UNPROCESSED)
  const item = await rejectPurchaseOrder(superadminCtx, fresh.id, rejection(), meta, NOW)
  assert.deepEqual([item.issue, (await closuresOf(UNPROCESSED))[0]?.jobId], [2, null])
})

test('PO yang di-reject lalu dihapus menyimpan kedua riwayatnya', async () => {
  const { superadminCtx, po } = await packingSetup()
  await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  await deletePurchaseOrder(superadminCtx, po.id, { reason: 'dibatalkan pembeli' }, meta, NOW)
  assert.deepEqual((await closuresOf(po.number)).map(closure => [closure.kind, closure.issue]), [['reject', 1], ['hapus', 2]])
})

test('Admin tidak bisa me-reject dan Superadmin wajib konfirmasi password', async () => {
  const { adminCookie, po } = await packingSetup()
  const send = (cookie: string) => call(rejectRoute, { method: 'POST', cookie, params: { id: po.id }, body: rejection() })
  assert.equal(await errorCode(await send(adminCookie)), 'FORBIDDEN')
  const { cookie } = await signedIn('superadmin', 'Superadmin Reject')
  assert.equal(await errorCode(await send(cookie)), 'STEP_UP_REQUIRED')
  assert.deepEqual(await closuresOf(po.number), [])
})

test('deadline sebelum tanggal terbit ditolak tanpa menutup terbitan', async () => {
  const { superadminCtx, po } = await packingSetup()
  await assert.rejects(rejectPurchaseOrder(superadminCtx, po.id, rejection({ deadline: '2026-12-27' }), meta, NOW), { message: 'Deadline lebih awal dari tanggal terbit.' })
  assert.deepEqual([await closuresOf(po.number), await jobActivity(await jobIdOf(po.number))], [[], true])
})

test('nomor yang sudah memakai 99 urutan batch tidak bisa di-reject', async () => {
  const { superadminCtx, po } = await packingSetup()
  const jobId = await jobIdOf(po.number)
  const [job] = await db().select({ lots: productionJobs.lots }).from(productionJobs).where(eq(productionJobs.id, jobId))
  await db().update(productionJobs).set({ lots: Array.from({ length: 99 }, () => job!.lots[0]!) }).where(eq(productionJobs.id, jobId))
  await assert.rejects(rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW), { message: 'Nomor PO ini sudah memakai 99 urutan batch. Buat PO dengan nomor baru.' })
  assert.equal(await jobActivity(jobId), true)
})

test('dua Reject bersamaan hanya satu yang berhasil', async () => {
  const { superadminCtx, po } = await packingSetup()
  const results = await Promise.allSettled([rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW), rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)])
  const [failed] = results.flatMap(result => (result.status === 'rejected' ? [String(result.reason.message)] : []))
  assert.deepEqual([results.filter(result => result.status === 'fulfilled').length, failed], [1, OLD_SCREEN])
  assert.equal((await poNamed(superadminCtx, po.number)).issue, 2)
})

test('Ubah PO tidak bisa mengganti nomor PO terbitan ke-2 atau memakai nomor yang ditutup', async () => {
  const { superadminCtx, cantigaId, po } = await packingSetup()
  const input = { producerId: cantigaId, issued: '2026-11-17', planned: '', deadline: '2027-01-10', ean13: po.ean13!, qty: 375 }
  const rename = (id: string, number: string) => updatePurchaseOrder(superadminCtx, id, { ...input, number }, 'ganti nomor', meta, NOW)
  const rejected = await poNamed(superadminCtx, UNPROCESSED)
  await rejectPurchaseOrder(superadminCtx, rejected.id, rejection(), meta, NOW)
  await assert.rejects(rename(rejected.id, 'PO.009/CNTG/FLEXO/2026'), { message: 'Nomor PO yang pernah di-reject tidak bisa diganti.' })
  await deletePurchaseOrder(superadminCtx, po.id, { reason: 'dibatalkan pembeli' }, meta, NOW)
  const created = await createPurchaseOrder(superadminCtx, { ...input, number: 'PO.003/CNTG/FLEXO/2026' }, null, meta, NOW)
  await assert.rejects(rename(created.id, 'PO.1/CNTG/FLEXO/2026'), { message: 'Nomor PO.1/CNTG/FLEXO/2026 pernah dihapus atau di-reject. Pakai nomor lain.' })
  assert.equal((await rename(created.id, 'PO.004/CNTG/FLEXO/2026')).number, 'PO.004/CNTG/FLEXO/2026')
})

test('nomor terbitan tampil di stasiun packing, daftar siap kirim, dan Dashboard', async () => {
  const { superadminCtx, admin, staff, po } = await packingSetup()
  await rejectPurchaseOrder(superadminCtx, po.id, rejection(), meta, NOW)
  const stickers = await prepare(admin, po.id, 2)
  assert.equal((await adminDashboard(admin, NOW)).deadlineRows.find(row => row.number === po.number)?.issue, 2)
  const opened = await openCarton(staff, { text: stickers[0]!.barcode! }, meta, NOW)
  assert.equal(opened.carton.issue, 2)
  await cancelPacking(staff, opened.carton.id, opened.openId, { scanned: 0, lack: false }, meta, NOW)
  await packOne(staff, stickers[0]!)
  const overview = await stationOverview(staff, NOW)
  assert.deepEqual([overview.doneToday.map(row => row.issue), overview.pending.map(row => row.issue)], [[2], [2]])
  assert.deepEqual((await readyBatches(admin)).batches.flatMap(batch => batch.pos).map(item => [item.number, item.issue]), [[po.number, 2]])
})
