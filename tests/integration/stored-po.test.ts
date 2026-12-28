import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { GET } from '@/app/api/v1/stored-purchase-orders/[id]/route'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { purchaseOrders } from '@/server/db/schema'
import { adminDashboard, monitorSnapshot } from '@/server/services/overview-service'
import { checkPurchaseOrder, createPurchaseOrder, deletePurchaseOrder, listPurchaseOrders, purchaseOrderFormOptions, rejectPurchaseOrder } from '@/server/services/po-service'
import { cancelShipment } from '@/server/services/shipment-actions-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { storedPurchaseOrder, storedPurchaseOrders, type StoredPo } from '@/server/services/stored-po-service'
import type { AuthContext } from '@/server/sessions'
import { cartonStatuses, jobIdOf } from '../support/issues'
import { contextOf, PACKING_NOW as NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { confirmStepUp, signedIn } from './flows'
import { call, createProducer, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000049', ip: '10.0.0.49', userAgent: 'integration-test' }
const REJECT_INPUT = { issue: 1, reason: 'barang ditarik', issued: '2026-11-18', deadline: '2026-12-10', product: null }
const LATER = new Date(NOW.getTime() + 60 * 60 * 1000)

const freshSetup = async () => {
  const setup = await shippingSetup()
  await confirmStepUp(setup.adminCookie)
  return { ...setup, admin: await contextOf(setup.adminCookie) }
}

const deliver = async (admin: AuthContext, poId: string, count: number, now: Date) => {
  const { shipment } = await printShipment(admin, { poIds: [poId], note: null }, meta, now)
  const cartonIds = (await shipmentDetail(admin, shipment.id)).pos.flatMap(po => po.cartons.map(carton => carton.id)).slice(0, count)
  return (await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, now)).shipment
}

const isListed = async (ctx: AuthContext, number: string) => (await listPurchaseOrders(ctx, NOW)).some(item => item.number === number)

const picked = (row: StoredPo | undefined) => row && { kind: row.kind, number: row.number, shipments: row.shipments }

const deliveredSetup = async () => {
  const setup = await freshSetup()
  const shipment = await deliver(setup.admin, setup.po2.id, 5, NOW)
  return { ...setup, shipment }
}

test('semua kardus Terkirim: pindah ke PO Tersimpan; sebagian: tetap; validasi dibatalkan: kembali', async () => {
  const { admin, po2 } = await freshSetup()
  const first = await deliver(admin, po2.id, 3, NOW)
  assert.deepEqual([await isListed(admin, po2.number), await storedPurchaseOrders(admin, NOW)], [true, []])
  const last = await deliver(admin, po2.id, 2, LATER)
  assert.equal(await isListed(admin, po2.number), false)
  const [stored] = await storedPurchaseOrders(admin, NOW)
  assert.deepEqual(picked(stored), { kind: 'selesai', number: po2.number, shipments: [first.number, last.number] })
  assert.deepEqual([stored?.id, stored?.poId, stored?.issue, stored?.total, stored?.closedAt, stored?.producer.name], [po2.id, po2.id, 1, 5, LATER.toISOString(), 'Cantiga'])
  await cancelShipment(admin, last.id, { version: last.version, reason: 'salah file' }, meta, NOW)
  assert.deepEqual([await isListed(admin, po2.number), await storedPurchaseOrders(admin, NOW)], [true, []])
  await assert.rejects(storedPurchaseOrder(admin, po2.id, NOW), { code: 'NOT_FOUND' })
})

test('data Master PO berubah setelah Terkirim semua: tetap di PO Tersimpan dengan isi yang dikirim', async () => {
  const { admin, po2 } = await deliveredSetup()
  await db().update(purchaseOrders).set({ perBox: 7, qty: 999 }).where(eq(purchaseOrders.id, po2.id))
  assert.equal(await isListed(admin, po2.number), false)
  const stored = (await storedPurchaseOrders(admin, NOW)).find(row => row.number === po2.number)
  assert.deepEqual([stored?.qty, stored?.total], [po2.qty, 5])
  const detail = await storedPurchaseOrder(admin, po2.id, NOW)
  assert.deepEqual([detail.perBox, detail.cartons.length, detail.cartons.reduce((sum, carton) => sum + carton.qty, 0)], [po2.perBox, 5, po2.qty])
})

test('terbitan yang di-reject masuk, yang dihapus tidak, dan tetap ada setelah PO-nya dihapus', async () => {
  const { superadminCtx, admin, po, po2 } = await freshSetup()
  await rejectPurchaseOrder(superadminCtx, po.id, REJECT_INPUT, meta, NOW)
  assert.equal(await isListed(admin, po.number), true)
  await deletePurchaseOrder(superadminCtx, po2.id, { reason: 'salah unggah' }, meta, NOW)
  const again = (await listPurchaseOrders(superadminCtx, NOW)).find(item => item.number === po.number)
  await deletePurchaseOrder(superadminCtx, again!.id, { reason: 'salah unggah' }, meta, NOW)
  assert.deepEqual((await storedPurchaseOrders(superadminCtx, NOW)).map(row => [row.kind, row.number, row.issue, row.poId, row.closedAt]), [['reject', po.number, 1, null, NOW.toISOString()]])
})

test('PO yang semua kardusnya Terkirim di-reject dari PO Tersimpan: terbitan lama jadi Reject, terbitan ke-2 masuk Daftar PO', async () => {
  const { superadminCtx, po2, shipment } = await deliveredSetup()
  const deliveredJob = await jobIdOf(po2.number)
  const [delivered] = await storedPurchaseOrders(superadminCtx, NOW)
  await rejectPurchaseOrder(superadminCtx, delivered!.poId!, REJECT_INPUT, meta, NOW)
  assert.deepEqual((await storedPurchaseOrders(superadminCtx, NOW)).map(row => [row.kind, row.issue, row.shipments]), [['reject', 1, [shipment.number]]])
  assert.equal((await listPurchaseOrders(superadminCtx, NOW)).find(item => item.number === po2.number)?.issue, 2)
  assert.deepEqual(Object.values(await cartonStatuses(deliveredJob)), ['terkirim', 'terkirim', 'terkirim', 'terkirim', 'terkirim'])
})

test('detail reject memuat alasan, nama, produk dan qty lama, BN, kardus, dan surat jalan', async () => {
  const { superadminCtx, admin, po, printed } = await freshSetup()
  const { shipment } = await printShipment(admin, { poIds: [po.id], note: null }, meta, NOW)
  await rejectPurchaseOrder(superadminCtx, po.id, { ...REJECT_INPUT, product: { ean13: po.ean13!, qty: 30 } }, meta, NOW)
  const [stored] = await storedPurchaseOrders(admin, NOW)
  const detail = await storedPurchaseOrder(admin, stored!.id, NOW)
  assert.deepEqual(detail.rejected, { reason: 'barang ditarik', by: 'Superadmin Packing', at: NOW.toISOString() })
  assert.deepEqual([detail.product, detail.variant, detail.qty, detail.total, detail.issued, detail.deadline], [po.product, po.variant, 375, 25, po.issued, po.deadline])
  assert.deepEqual([detail.lots[0]?.bn, detail.cartons.length, detail.shipments], ['PX/2/261117-01', 25, [shipment.number]])
  assert.deepEqual(
    detail.cartons.slice(0, 4).map(carton => [carton.barcode, carton.status, carton.packing?.by ?? null]),
    [
      [printed[0]!.barcode, 'Ditarik', 'Staf Satu'],
      [printed[1]!.barcode, 'Ditarik', 'Staf Satu'],
      [printed[2]!.barcode, 'Ditarik', null],
      [null, null, null],
    ],
  )
})

test('PO yang di-reject sebelum disiapkan tetap tercatat tanpa kardus', async () => {
  const { superadminCtx, cantigaId, po } = await freshSetup()
  const created = await createPurchaseOrder(superadminCtx, { producerId: cantigaId, number: 'PO.009/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-12-30', ean13: po.ean13!, qty: 45 }, null, meta, NOW)
  await rejectPurchaseOrder(superadminCtx, created.id, REJECT_INPUT, meta, NOW)
  const [stored] = await storedPurchaseOrders(superadminCtx, NOW)
  const detail = await storedPurchaseOrder(superadminCtx, stored!.id, NOW)
  assert.deepEqual([detail.number, detail.kind, detail.qty, detail.total, detail.lots, detail.cartons, detail.shipments], [created.number, 'reject', 45, 3, [], [], []])
})

test('Admin hanya melihat produsennya, Staf ditolak, id asing tidak ditemukan', async () => {
  const { superadminCtx, adminCookie, staffCookie, po } = await freshSetup()
  await rejectPurchaseOrder(superadminCtx, po.id, REJECT_INPUT, meta, NOW)
  const [stored] = await storedPurchaseOrders(superadminCtx, NOW)
  const otherCookie = (await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 }))).cookie
  assert.deepEqual(await storedPurchaseOrders(await contextOf(otherCookie), NOW), [])
  const open = async (cookie: string, id: string) => call(GET, { cookie, params: { id } })
  assert.equal(await errorCode(await open(staffCookie, stored!.id)), 'FORBIDDEN')
  assert.equal(await errorCode(await open(otherCookie, stored!.id)), 'NOT_FOUND')
  assert.equal(await errorCode(await open(adminCookie, po.id)), 'NOT_FOUND')
  assert.equal((await open(adminCookie, stored!.id)).status, 200)
})

test('Dashboard, Monitor, nomor ganda, dan nomor berikutnya tetap menghitung PO Tersimpan', async () => {
  const { superadminCtx, admin, cantigaId, po2 } = await deliveredSetup()
  assert.equal(await isListed(admin, po2.number), false)
  const [dashboard, monitor] = await Promise.all([adminDashboard(admin, NOW), monitorSnapshot(admin, NOW)])
  assert.deepEqual([dashboard.total, (await listPurchaseOrders(admin, NOW)).length], [2, 1])
  assert.equal(monitor.stats.readyToday, 5)
  const sameNumber = { producerId: cantigaId, number: po2.number, issued: '2026-11-18', planned: '', deadline: '2026-12-30', ean13: po2.ean13!, qty: 10 }
  assert.match((await checkPurchaseOrder(superadminCtx, sameNumber, null, NOW)).problems[0] ?? '', /sudah ada/)
  const options = await purchaseOrderFormOptions(superadminCtx, NOW)
  assert.match(options.suggestions[cantigaId] ?? '', /^PO\.0*3\//)
})
