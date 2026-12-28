import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { GET as monitorRoute } from '@/app/api/v1/monitor/route'
import type { LotInput } from '@/domain/po/lots'
import type { RequestMeta } from '@/server/audit'
import { config } from '@/server/config'
import { unpackCarton } from '@/server/services/packing-service'
import { adminDashboard, monitorSnapshot } from '@/server/services/overview-service'
import { listPurchaseOrders } from '@/server/services/po-service'
import { printBatchLabels, saveLots } from '@/server/services/production-service'
import { cancelShipment } from '@/server/services/shipment-actions-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { contextOf, packingSetup, packOne, PACKING_NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { MAXICURE_EAN_ROW } from '../support/source-files'
import { confirmStepUp, signedIn } from './flows'
import { call, createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000031', ip: '10.0.0.31', userAgent: 'integration-test' }

const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]

const DAY = 24 * 60 * 60 * 1000

const forbidden = { code: 'FORBIDDEN' }

const evidenceRoot = (): string => {
  const root = config().suratJalanDir
  assert.ok(root)
  return root
}

test('Dashboard Admin menghitung PO produsennya sendiri', async () => {
  const { admin } = await packingSetup({ eanExtra: [MAXICURE_EAN_ROW] })
  const now = await adminDashboard(admin, PACKING_NOW)
  assert.deepEqual(
    [now.total, now.printedToday, now.printedEver, now.fresh, now.producing, now.lateCount, now.dueToday],
    [2, 1, 1, 1, 0, 0, 0],
  )
  const due = await adminDashboard(admin, new Date('2026-11-20T03:00:00Z'))
  assert.deepEqual([due.dueToday, due.printedToday, due.printedEver], [2, 0, 1])
  assert.deepEqual(
    due.deadlineRows.map(row => row.number),
    ['PO.001/CNTG/FLEXO/2026', 'PO.002/CNTG/FLEXO/2026'],
  )
  const late = await adminDashboard(admin, new Date('2026-11-21T03:00:00Z'))
  assert.equal(late.lateCount, 2)
  assert.ok(late.deadlineRows.every(row => row.late && row.status === 'Terlambat'))
})

test('Sedang Diproduksi berisi PO dengan label batch tanpa label kardus', async () => {
  const { admin } = await packingSetup({ eanExtra: [MAXICURE_EAN_ROW] })
  const po2 = (await listPurchaseOrders(admin, PACKING_NOW)).find(item => item.number === 'PO.002/CNTG/FLEXO/2026')
  assert.ok(po2)
  await saveLots(admin, po2.id, ONE_BATCH, meta, PACKING_NOW)
  await printBatchLabels(admin, po2.id, { size: 'besar' }, meta, PACKING_NOW)
  const dashboard = await adminDashboard(admin, PACKING_NOW)
  assert.equal(dashboard.producing, 1)
  for (const day of [PACKING_NOW, new Date('2026-11-21T03:00:00Z')])
    assert.equal((await listPurchaseOrders(admin, day)).filter(item => item.producing).length, (await adminDashboard(admin, day)).producing)
  assert.deepEqual(dashboard.producingRows[0], { id: po2.id, number: 'PO.002/CNTG/FLEXO/2026', issue: 1, product: 'Maxicure', variant: '500 ml', batchOn: '2026-11-18', batchBy: 'Admin Cantiga', reprintOk: false })
})

test('Admin produsen lain tidak melihat PO Cantiga; Superadmin dan Staf ditolak', async () => {
  const { superadminCtx, staff } = await packingSetup()
  const otherId = await createProducer('UJIX', 'Produsen Uji X')
  const other = await contextOf((await signedIn('admin', 'Admin Uji X', otherId)).cookie)
  assert.equal((await adminDashboard(other, PACKING_NOW)).total, 0)
  assert.equal((await monitorSnapshot(other, PACKING_NOW)).stats.backlog, 0)
  await assert.rejects(adminDashboard(superadminCtx, PACKING_NOW), forbidden)
  await assert.rejects(monitorSnapshot(superadminCtx, PACKING_NOW), forbidden)
  await assert.rejects(adminDashboard(staff, PACKING_NOW), forbidden)
  await assert.rejects(monitorSnapshot(staff, PACKING_NOW), forbidden)
})

test('Monitor menghitung packing hari ini dan Siap jalan dari surat jalan yang dicetak hari ini', async () => {
  const { admin, po } = await shippingSetup()
  await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  const today = await monitorSnapshot(admin, PACKING_NOW)
  assert.equal(today.producer, 'Cantiga')
  assert.equal(today.at, PACKING_NOW.toISOString())
  assert.deepEqual([today.stats.packedToday, today.stats.siapJalan, today.stats.toShip, today.stats.readyToday], [7, 2, 5, 2])
  const tomorrow = await monitorSnapshot(admin, new Date(PACKING_NOW.getTime() + DAY))
  assert.deepEqual([tomorrow.stats.readyToday, tomorrow.stats.packedToday], [0, 0])
})

test('Siap jalan hari ini mengabaikan surat jalan batal dan kardus tidak ikut', async () => {
  const { admin, adminCookie, po2 } = await shippingSetup()
  const first = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const readyToday = async (): Promise<number> => (await monitorSnapshot(admin, PACKING_NOW)).stats.readyToday
  assert.equal(await readyToday(), 5)
  const cartonIds = (await shipmentDetail(admin, first.shipment.id)).pos[0]?.cartons.map(carton => carton.id) ?? []
  try {
    await deliverShipment(admin, first.shipment.id, { reading: readingOf(first.shipment.number), version: first.shipment.version, cartonIds: cartonIds.slice(0, 3), note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, PACKING_NOW)
  } finally {
    await rm(evidenceRoot(), { recursive: true, force: true })
  }
  assert.equal(await readyToday(), 3)
  const second = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  assert.equal(await readyToday(), 5)
  await confirmStepUp(adminCookie)
  const fresh = await contextOf(adminCookie)
  await cancelShipment(fresh, second.shipment.id, { version: second.shipment.version, reason: 'salah pilih PO' }, meta, PACKING_NOW)
  assert.equal(await readyToday(), 3)
})

test('pergantian hari Jakarta: cetak 23.30 WIB dihitung pada hari itu', async () => {
  const { admin, po } = await shippingSetup()
  await printShipment(admin, { poIds: [po.id], note: null }, meta, new Date('2026-11-18T16:30:00Z'))
  const beforeMidnight = new Date('2026-11-18T16:45:00Z')
  const afterMidnight = new Date('2026-11-18T17:05:00Z')
  assert.equal((await monitorSnapshot(admin, beforeMidnight)).stats.readyToday, 2)
  assert.equal((await monitorSnapshot(admin, afterMidnight)).stats.readyToday, 0)
  assert.equal((await adminDashboard(admin, beforeMidnight)).printedToday, 2)
  assert.equal((await adminDashboard(admin, afterMidnight)).printedToday, 0)
})

test('kardus yang packing-nya dibatalkan tidak dihitung selesai hari ini', async () => {
  const { staff, adminCookie, printed } = await packingSetup()
  const closed = await packOne(staff, printed[0]!)
  await confirmStepUp(adminCookie)
  const fresh = await contextOf(adminCookie)
  assert.equal((await monitorSnapshot(fresh, PACKING_NOW)).stats.packedToday, 1)
  await unpackCarton(fresh, closed.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW)
  const stats = (await monitorSnapshot(fresh, PACKING_NOW)).stats
  assert.deepEqual([stats.packedToday, stats.ready], [0, 3])
})

test('endpoint Monitor hanya untuk Admin: Superadmin dan Staf 403, tanpa sesi 401', async () => {
  const { adminCookie, staffCookie } = await packingSetup()
  const superadmin = await signedIn('superadmin', 'Superadmin Monitor')
  const admin = await call(monitorRoute, { cookie: adminCookie })
  assert.equal(admin.status, 200)
  assert.equal(((await admin.json()) as { producer: string }).producer, 'Cantiga')
  assert.equal(admin.headers.get('cache-control'), 'no-store')
  assert.equal((await call(monitorRoute, { cookie: superadmin.cookie })).status, 403)
  assert.equal((await call(monitorRoute, { cookie: staffCookie })).status, 403)
  assert.equal((await call(monitorRoute)).status, 401)
})
