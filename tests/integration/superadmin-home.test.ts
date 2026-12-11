import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import type { RequestMeta } from '@/server/audit'
import { config } from '@/server/config'
import { listPurchaseOrders } from '@/server/services/po-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { superadminHome } from '@/server/services/superadmin-home-service'
import { packingSetup, PACKING_NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000042', ip: '10.0.0.42', userAgent: 'integration-test' }

const evidenceRoot = (): string => {
  const root = config().suratJalanDir
  assert.ok(root)
  return root
}

test('Beranda Superadmin: kartu produsen aktif dengan PO, akun, produk, pcs, dan kardus', async () => {
  const { admin, superadminCtx, po2 } = await shippingSetup()
  const sheet = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const cartonIds = (await shipmentDetail(admin, sheet.shipment.id)).pos[0]?.cartons.map(carton => carton.id) ?? []
  try {
    await deliverShipment(admin, sheet.shipment.id, { reading: readingOf(sheet.shipment.number), version: sheet.shipment.version, cartonIds, note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, PACKING_NOW)
  } finally {
    await rm(evidenceRoot(), { recursive: true, force: true })
  }
  await createProducer('BINA', 'Bina')
  await createProducer('TBBS', 'Tiga Berkah', 'inactive')
  const planned = (await listPurchaseOrders(admin, PACKING_NOW)).reduce((sum, item) => sum + item.cartons.total, 0)
  const cards = await superadminHome(superadminCtx)
  assert.deepEqual(
    cards.map(card => [card.name, card.poCount, card.admins, card.staff, card.products, card.ordered, card.cartonsDone, card.cartonsTotal, card.cartonsShipped, card.lastPacked]),
    [
      ['Bina', 0, 0, 0, 0, 0, 0, 0, 0, null],
      ['Cantiga', 2, 1, 1, 2, 450, 7, planned, 5, PACKING_NOW.toISOString()],
    ],
  )
})

test('Beranda Superadmin hanya untuk Superadmin', async () => {
  const { admin, staff } = await packingSetup()
  await assert.rejects(superadminHome(admin), { code: 'FORBIDDEN' })
  await assert.rejects(superadminHome(staff), { code: 'FORBIDDEN' })
})
