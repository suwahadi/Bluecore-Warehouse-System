import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import type { RequestMeta } from '@/server/audit'
import { config } from '@/server/config'
import { producerStockPage } from '@/server/services/producer-stock-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { packingSetup, PACKING_NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000041', ip: '10.0.0.41', userAgent: 'integration-test' }

const evidenceRoot = (): string => {
  const root = config().suratJalanDir
  assert.ok(root)
  return root
}

test('Stok Produsen: dipesan, dipacking, terkirim per produk dari PO dan kardus', async () => {
  const { admin, superadminCtx, cantigaId, po2, printed } = await shippingSetup()
  const sheet = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const cartonIds = (await shipmentDetail(admin, sheet.shipment.id)).pos[0]?.cartons.map(carton => carton.id) ?? []
  assert.equal(cartonIds.length, 5)
  try {
    await deliverShipment(admin, sheet.shipment.id, { reading: readingOf(sheet.shipment.number), version: sheet.shipment.version, cartonIds, note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, PACKING_NOW)
  } finally {
    await rm(evidenceRoot(), { recursive: true, force: true })
  }
  const page = await producerStockPage(superadminCtx)
  const at = PACKING_NOW.toISOString()
  assert.deepEqual(
    page.rows.map(row => [row.producer, row.product, row.variant, row.poCount, row.ordered, row.packed, row.shipped, row.status, row.lastPacked]),
    [
      ['Cantiga', 'Maxicure', '500 ml', 1, 75, 75, 75, 'Terkirim', at],
      ['Cantiga', 'Probiomax', '500 ml', 1, 375, printed[0]!.qty + printed[1]!.qty, 0, 'Proses packing', at],
    ],
  )
  assert.deepEqual(page.producers, [{ id: cantigaId, name: 'Cantiga' }])
})

test('PO tanpa EAN-13 tetap tampil; produsen tanpa PO tidak masuk filter', async () => {
  const { superadminCtx, cantigaId } = await packingSetup()
  await createProducer('TBBS', 'Tiga Berkah')
  const page = await producerStockPage(superadminCtx)
  const maxicure = page.rows.find(row => row.product === 'Maxicure')
  assert.deepEqual([maxicure?.ean13, maxicure?.ordered, maxicure?.packed, maxicure?.status, maxicure?.lastPacked], [null, 75, 0, 'Belum dipacking', null])
  assert.deepEqual(page.producers, [{ id: cantigaId, name: 'Cantiga' }])
})

test('Stok Produsen hanya untuk Superadmin', async () => {
  const { admin, staff } = await packingSetup()
  await assert.rejects(producerStockPage(admin), { code: 'FORBIDDEN' })
  await assert.rejects(producerStockPage(staff), { code: 'FORBIDDEN' })
})
