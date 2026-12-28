import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { LotInput } from '@/domain/po/lots'
import { ALL_WITHDRAWN, type ShipmentRow } from '@/domain/shipping/shipment'
import type { RequestMeta } from '@/server/audit'
import { listPurchaseOrders, rejectPurchaseOrder } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { cancelShipment } from '@/server/services/shipment-actions-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { listShipments, printShipment, readyBatches, shipmentDetail } from '@/server/services/shipment-service'
import type { AuthContext } from '@/server/sessions'
import { cartonStatuses, jobIdOf } from '../support/issues'
import { contextOf, PACKING_NOW as NOW, packOne } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { confirmStepUp } from './flows'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000047', ip: '10.0.0.47', userAgent: 'integration-test' }

const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]

const shipped = async (poIndexes: Array<1 | 2>) => {
  const setup = await shippingSetup()
  await confirmStepUp(setup.adminCookie)
  const admin = await contextOf(setup.adminCookie)
  const poIds = poIndexes.map(index => (index === 1 ? setup.po.id : setup.po2.id))
  const { shipment } = await printShipment(admin, { poIds, note: null }, meta, NOW)
  const reject = () => rejectPurchaseOrder(setup.superadminCtx, setup.po.id, { issue: 1, reason: 'barang ditarik', issued: '2026-11-18', deadline: '2026-12-10', product: null }, meta, NOW)
  return { ...setup, admin, shipment, reject, oldJob: await jobIdOf(setup.po.number) }
}

const cartonsOf = async (admin: AuthContext, shipmentId: string, number: string) => (await shipmentDetail(admin, shipmentId)).pos.find(po => po.number === number)?.cartons ?? []

const deliver = (admin: AuthContext, shipment: ShipmentRow, cartonIds: string[]) =>
  deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, NOW)

test('Reject saat Siap jalan: validasi hanya mengubah kardus PO lain', async () => {
  const { admin, po, po2, shipment, reject, oldJob } = await shipped([1, 2])
  await reject()
  const withdrawn = await cartonsOf(admin, shipment.id, po.number)
  assert.deepEqual(withdrawn.map(carton => carton.state), ['ditarik', 'ditarik'])
  const [row] = await listShipments(admin)
  assert.deepEqual(row?.cartons, { printed: 7, delivered: 0, open: 5, withdrawn: 2 })
  const others = (await cartonsOf(admin, shipment.id, po2.number)).map(carton => carton.id)
  await assert.rejects(deliver(admin, shipment, [...others, withdrawn[0]!.id]), { message: 'Pilihan kardus tidak cocok dengan surat jalan. Muat ulang halaman.' })
  const result = await deliver(admin, shipment, others.slice(0, 4))
  assert.deepEqual([result.delivered, result.returned, result.shipment.cartons], [4, 1, { printed: 7, delivered: 4, open: 0, withdrawn: 2 }])
  assert.deepEqual(await cartonStatuses(oldJob), { 1: 'ditarik', 2: 'ditarik', 3: 'ditarik' })
  assert.deepEqual(await cartonStatuses(await jobIdOf(po2.number)), { 1: 'terkirim', 2: 'terkirim', 3: 'terkirim', 4: 'terkirim', 5: 'selesai' })
  assert.deepEqual((await cartonsOf(admin, shipment.id, po.number)).map(carton => carton.state), ['ditarik', 'ditarik'])
})

test('semua kardus ditarik: validasi ditolak, surat jalan masih bisa dibatalkan', async () => {
  const { admin, po, shipment, reject, oldJob } = await shipped([1])
  await reject()
  await assert.rejects(deliver(admin, shipment, []), { message: ALL_WITHDRAWN })
  const cancelled = await cancelShipment(admin, shipment.id, { version: shipment.version, reason: 'PO di-reject' }, meta, NOW)
  assert.deepEqual([cancelled.outcome, cancelled.shipment.cartons], ['cancelled', { printed: 2, delivered: 0, open: 2, withdrawn: 0 }])
  assert.deepEqual(await cartonStatuses(oldJob), { 1: 'ditarik', 2: 'ditarik', 3: 'ditarik' })
  assert.equal((await readyBatches(admin)).batches.flatMap(batch => batch.pos).some(item => item.number === po.number), false)
})

test('validasi surat jalan lama dibatalkan: kardus terbitan lama ditarik dan tidak kembali ke Daftar PO', async () => {
  const { admin, po, shipment, reject, oldJob } = await shipped([1])
  const cartonIds = (await cartonsOf(admin, shipment.id, po.number)).map(carton => carton.id)
  const delivered = await deliver(admin, shipment, cartonIds)
  await reject()
  assert.deepEqual(await cartonStatuses(oldJob), { 1: 'terkirim', 2: 'terkirim', 3: 'ditarik' })
  assert.deepEqual((await cartonsOf(admin, shipment.id, po.number)).map(carton => carton.state), ['diterima', 'diterima'])
  const undone = await cancelShipment(admin, shipment.id, { version: delivered.shipment.version, reason: 'salah file' }, meta, NOW)
  assert.deepEqual([undone.outcome, undone.shipment.cartons], ['unvalidated', { printed: 2, delivered: 0, open: 0, withdrawn: 2 }])
  assert.deepEqual(await cartonStatuses(oldJob), { 1: 'ditarik', 2: 'ditarik', 3: 'ditarik' })
  assert.equal((await listPurchaseOrders(admin, NOW)).find(item => item.number === po.number)?.cartonsDone, 0)
})

test('surat jalan baru hanya memuat kardus terbitan aktif', async () => {
  const { admin, staff, po, reject } = await shipped([1])
  await reject()
  await saveLots(admin, po.id, ONE_BATCH, meta, NOW)
  await printBatchLabels(admin, po.id, { size: 'besar' }, meta, NOW)
  const { stickers } = await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  await packOne(staff, stickers[0]!)
  const { shipment, sheet } = await printShipment(admin, { poIds: [po.id], note: null }, meta, NOW)
  assert.deepEqual(sheet.rows.map(row => [row.count, row.cartons]), [[1, '1/25']])
  assert.deepEqual((await cartonsOf(admin, shipment.id, po.number)).map(carton => carton.code), [stickers[0]!.code])
})
