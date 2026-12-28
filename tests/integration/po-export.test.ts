import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { POST } from '@/app/api/v1/purchase-orders/export/route'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents } from '@/server/db/schema'
import { startImport } from '@/server/services/data-source-service'
import { exportMasterPo } from '@/server/services/po-export-service'
import { createPurchaseOrder, deletePurchaseOrder, listPurchaseOrders, rejectPurchaseOrder } from '@/server/services/po-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { storedPurchaseOrders } from '@/server/services/stored-po-service'
import { readWorkbook } from '@/server/sources/workbook'
import { contextOf, PACKING_NOW as NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { confirmStepUp, signedIn } from './flows'
import { auditCount, call, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000050', ip: '10.0.0.50', userAgent: 'integration-test' }
const REJECT_INPUT = { issue: 1, reason: 'barang ditarik', issued: '2027-01-04', deadline: '2027-01-20', product: null }

const sheetsOf = (bytes: Uint8Array) => readWorkbook('ekspor.xlsx', bytes).sheets

const numbersIn = (bytes: Uint8Array): string[] => sheetsOf(bytes).flatMap(sheet => sheet.rows.slice(1).map(row => String(row[2])))

const exportSetup = async () => {
  const setup = await shippingSetup()
  await confirmStepUp(setup.adminCookie)
  const added = async (number: string) =>
    createPurchaseOrder(setup.superadminCtx, { producerId: setup.cantigaId, number, issued: '2026-11-17', planned: '2026-11-16', deadline: '2026-12-30', ean13: setup.po.ean13!, qty: 45 }, null, meta, NOW)
  const rejected = await added('PO.003/CNTG/FLEXO/2026')
  const deleted = await added('PO.004/CNTG/FLEXO/2026')
  await rejectPurchaseOrder(setup.superadminCtx, rejected.id, REJECT_INPUT, meta, NOW)
  await deletePurchaseOrder(setup.superadminCtx, deleted.id, { reason: null }, meta, NOW)
  const admin = await contextOf(setup.adminCookie)
  const { shipment } = await printShipment(admin, { poIds: [setup.po2.id], note: null }, meta, NOW)
  const cartonIds = (await shipmentDetail(admin, shipment.id)).pos.flatMap(po => po.cartons.map(carton => carton.id))
  await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, NOW)
  return setup
}

test('Ekspor semua memuat PO Tersimpan tanpa terbitan di-reject atau PO dihapus, lalu terbaca sama persis saat diimpor balik', async () => {
  const { superadminCtx, po2 } = await exportSetup()
  assert.equal((await storedPurchaseOrders(superadminCtx, NOW)).filter(row => row.kind === 'selesai').length, 1)
  const { name, bytes } = await exportMasterPo(superadminCtx, { ids: null }, meta, NOW)
  assert.match(name, /^Master PO - 2026-11-\d\d \d\d\.\d\d\.xlsx$/)
  assert.deepEqual(numbersIn(bytes), ['PO.001/CNTG/FLEXO/2026', 'PO.002/CNTG/FLEXO/2026', 'PO.003/CNTG/FLEXO/2026'])
  const row = sheetsOf(bytes)[0]?.rows.find(cells => cells[2] === po2.number)
  assert.deepEqual([row?.[0], row?.[3], row?.[16], row?.slice(17)], ['Terkirim', 'Cantiga', 5, ['ya', '5/5', '5/5', '5/5', '5/5', 'Master PO']])
  const review = await startImport(superadminCtx, 'po', { name, bytes }, NOW)
  assert.deepEqual([review.merge?.same, review.merge?.conflicts, review.merge?.deleted, review.totals.added, review.merge?.missingColumns], [3, [], [], 0, []])
})

test('Sesuai tampilan hanya memuat PO yang dikirim, dengan urutan yang sama', async () => {
  const { superadminCtx, po, po2 } = await shippingSetup()
  assert.deepEqual(numbersIn((await exportMasterPo(superadminCtx, { ids: [po.id] }, meta, NOW)).bytes), [po.number])
  assert.deepEqual(numbersIn((await exportMasterPo(superadminCtx, { ids: [po2.id, po.id] }, meta, NOW)).bytes), [po2.number, po.number])
  await assert.rejects(exportMasterPo(superadminCtx, { ids: ['00000000-0000-4000-8000-000000000000'] }, meta, NOW), { message: 'Tidak ada PO yang bisa diekspor. Muat ulang halaman ini.' })
})

test('hanya Superadmin, file .xlsx, dan setiap ekspor tercatat', async () => {
  const { adminCookie, staffCookie, superadminCtx } = await shippingSetup()
  const superadminCookie = (await signedIn('superadmin', 'Superadmin Ekspor')).cookie
  const send = (cookie: string) => call(POST, { method: 'POST', cookie, body: { ids: null } })
  assert.equal(await errorCode(await send(adminCookie)), 'FORBIDDEN')
  assert.equal(await errorCode(await send(staffCookie)), 'FORBIDDEN')
  assert.equal(await auditCount('po.exported'), 0)
  const response = await send(superadminCookie)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  assert.match(response.headers.get('content-disposition') ?? '', /^attachment; filename="Master PO - \d{4}-\d\d-\d\d \d\d\.\d\d\.xlsx"$/)
  assert.equal(numbersIn(new Uint8Array(await response.arrayBuffer())).length, (await listPurchaseOrders(superadminCtx, NOW)).length)
  const [event] = await db().select().from(auditEvents).where(eq(auditEvents.action, 'po.exported'))
  assert.deepEqual(event?.after, { scope: 'semua', orders: 2 })
})
