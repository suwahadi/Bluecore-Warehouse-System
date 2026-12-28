import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { appSettings, cartons, producers, purchaseOrders, shipments } from '@/server/db/schema'
import { newId } from '@/server/security'
import { unpackCarton } from '@/server/services/packing-service'
import { listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { lastDelivery, listShipments, printShipment, readyBatches, shipmentDetail, shippingPage } from '@/server/services/shipment-service'
import { contextOf, packOne, PACKING_NOW } from '../support/packing'
import { setContacts, shippingSetup, TEST_SENDER } from '../support/shipping'
import { confirmStepUp, signedIn } from './flows'
import { auditCount, createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000022', ip: '10.0.0.22', userAgent: 'integration-test' }
const ALREADY_PRINTED = 'Kardus PO ini sudah ada di surat jalan yang dicetak. Cetak ulang diajukan ke Superadmin.'

const notFound = (error: unknown): boolean => error instanceof AppError && error.code === 'NOT_FOUND' && error.message === 'Surat jalan tidak tersedia atau sudah dibatalkan.'

test('cetak mengambil hanya kardus Selesai packing tanpa surat jalan', async () => {
  const { admin, po } = await shippingSetup()
  const { shipment, sheet } = await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  assert.equal(shipment.number, 'SJ/CNTG/11-2026/001')
  assert.equal(shipment.status, 'siap_jalan')
  assert.deepEqual(shipment.cartons, { printed: 2, delivered: 0, open: 2, withdrawn: 0 })
  assert.deepEqual(sheet.rows, [{ poNumber: 'PO.001/CNTG/FLEXO/2026', product: 'Probiomax', variant: '500 ml', count: 2, cartons: '1–2/25' }])
  assert.deepEqual(sheet.sender, TEST_SENDER)
  assert.equal(sheet.batch, 'Batch 1 · 17 Nov 2026')
  assert.equal(sheet.recipient.name, 'Gudang Uji')
  const detail = await purchaseOrderDetail(admin, po.id, PACKING_NOW)
  const rows = detail.job?.cartons ?? []
  assert.deepEqual(
    rows.slice(0, 3).map(row => [row.index, row.status, row.shipment]),
    [
      [1, 'Siap jalan', 'SJ/CNTG/11-2026/001'],
      [2, 'Siap jalan', 'SJ/CNTG/11-2026/001'],
      [3, 'Siap packing', null],
    ],
  )
  assert.equal(await auditCount('shipment.printed'), 1)
})

test('cetak kedua untuk PO yang sama ditolak sampai ada kardus baru dipacking', async () => {
  const { admin, po, staff, printed } = await shippingSetup()
  await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  await assert.rejects(printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW), { message: ALREADY_PRINTED })
  await packOne(staff, printed[2]!)
  const next = await printShipment(admin, { poIds: [po.id], note: 'Susulan' }, meta, PACKING_NOW)
  assert.equal(next.shipment.number, 'SJ/CNTG/11-2026/002')
  assert.equal(next.sheet.rows[0]?.cartons, '3/25')
  assert.equal(next.sheet.note, 'Susulan')
})

test('dua cetak paralel untuk PO berbeda mendapat nomor 001 dan 002', async () => {
  const { admin, po, po2 } = await shippingSetup()
  const results = await Promise.all([printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW), printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)])
  assert.deepEqual(results.map(result => result.shipment.number).sort(), ['SJ/CNTG/11-2026/001', 'SJ/CNTG/11-2026/002'])
})

test('PO yang semua kardusnya di surat jalan aktif berstatus Siap jalan', async () => {
  const { admin, po2 } = await shippingSetup()
  await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const listed = (await listPurchaseOrders(admin, PACKING_NOW)).find(item => item.id === po2.id)
  assert.equal(listed?.status, 'Siap jalan')
})

test('cetak ditolak berurutan', async () => {
  const { admin, po, po2, cantigaId } = await shippingSetup()
  await db().update(producers).set({ sjAddress: null }).where(eq(producers.id, cantigaId))
  await assert.rejects(printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW), { message: 'Lengkapi alamat produsen dulu.' })
  await setContacts(cantigaId)
  await db().delete(appSettings).where(eq(appSettings.key, 'shipping.recipient'))
  await assert.rejects(printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW), { message: 'Data penerima surat jalan belum diatur Superadmin.' })
  await setContacts(cantigaId)
  await assert.rejects(printShipment(admin, { poIds: [], note: null }, meta, PACKING_NOW), { message: 'Pilih PO yang siap kirim.' })
  await db().update(purchaseOrders).set({ issued: '2026-11-20' }).where(eq(purchaseOrders.id, po2.id))
  const otherId = await createProducer('LAIN', 'Produsen Lain')
  await db().update(purchaseOrders).set({ producerId: otherId }).where(eq(purchaseOrders.id, po2.id))
  await assert.rejects(printShipment(admin, { poIds: [po.id, po2.id], note: null }, meta, PACKING_NOW), { message: 'Satu surat jalan untuk satu produsen.' })
  await db().update(purchaseOrders).set({ producerId: cantigaId }).where(eq(purchaseOrders.id, po2.id))
  await assert.rejects(printShipment(admin, { poIds: [po.id, po2.id], note: null }, meta, PACKING_NOW), { message: 'Pilih PO dari satu batch.' })
})

test('Superadmin tidak bisa mencetak; Admin produsen lain tidak melihat surat jalan', async () => {
  const { admin, po, superadminCtx } = await shippingSetup()
  await assert.rejects(printShipment(superadminCtx, { poIds: [po.id], note: null }, meta, PACKING_NOW), (error: unknown) => error instanceof AppError && error.code === 'FORBIDDEN' && error.message === 'Surat jalan dicetak admin produsen.')
  const { shipment } = await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  const otherId = await createProducer('LAIN', 'Produsen Lain')
  const other = await contextOf((await signedIn('admin', 'Admin Lain', otherId)).cookie)
  assert.deepEqual(await listShipments(other), [])
  await assert.rejects(shipmentDetail(other, shipment.id), notFound)
  await assert.rejects(shipmentDetail(admin, '00000000-0000-4000-8000-000000000999'), notFound)
  const all = await listShipments(superadminCtx)
  assert.deepEqual(
    all.map(row => row.producer.code),
    ['CNTG'],
  )
  assert.equal(await lastDelivery(admin), null)
})

test('Batalkan packing ditolak untuk kardus Siap jalan', async () => {
  const { adminCookie, po, packed1 } = await shippingSetup()
  await confirmStepUp(adminCookie)
  const admin = await contextOf(adminCookie)
  await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  const [closed] = await db().select({ closedAt: cartons.closedAt }).from(cartons).where(eq(cartons.id, packed1[0]!.id))
  await assert.rejects(unpackCarton(admin, packed1[0]!.id, { reason: 'isi tertukar', packedAt: closed?.closedAt?.toISOString() ?? '' }, meta, PACKING_NOW), {
    message: 'Kardus ini sudah Siap jalan (ada di surat jalan tercetak). Batalkan surat jalannya dulu.',
  })
})

test('PO Perlu review tetap bisa dicetak dengan baris barang dari salinan beku', async () => {
  const { admin, po2 } = await shippingSetup()
  await db().update(purchaseOrders).set({ product: 'Nama Baru' }).where(eq(purchaseOrders.id, po2.id))
  const listed = (await listPurchaseOrders(admin, PACKING_NOW)).find(item => item.id === po2.id)
  assert.equal(listed?.status, 'Perlu review')
  const { sheet } = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  assert.equal(sheet.rows[0]?.product, 'Maxicure')
})

test('detail mengelompokkan kardus per PO dari salinan beku', async () => {
  const { admin, po2, packed2 } = await shippingSetup()
  const { shipment } = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const detail = await shipmentDetail(admin, shipment.id)
  assert.equal(detail.number, 'SJ/CNTG/11-2026/001')
  assert.equal(detail.pos.length, 1)
  assert.equal(detail.pos[0]?.number, 'PO.002/CNTG/FLEXO/2026')
  assert.equal(detail.pos[0]?.total, 5)
  assert.deepEqual(
    detail.pos[0]?.cartons.map(carton => [carton.id, carton.index, carton.state]),
    packed2.map((carton, offset) => [carton.id, offset + 1, 'dicetak']),
  )
})

test('detail membawa pcs per kardus dari hasil scan packing', async () => {
  const { admin, po2, printed2 } = await shippingSetup()
  const { shipment } = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const detail = await shipmentDetail(admin, shipment.id)
  assert.deepEqual(
    detail.pos[0]?.cartons.map(carton => carton.pcs),
    printed2.map(sticker => sticker.qty),
  )
})

test('PO siap cetak dikelompokkan per tanggal terbit dengan jumlah kardus yang belum masuk surat jalan', async () => {
  const { admin, po, po2, superadminCtx } = await shippingSetup()
  const before = await readyBatches(admin)
  assert.equal(before.count, 2)
  assert.deepEqual(
    before.batches.map(batch => [batch.key, batch.label, batch.pos.map(item => [item.number, item.product, item.variant, item.cartons])]),
    [
      [
        '2026-11-17',
        'Batch 1 · 17 Nov 2026',
        [
          ['PO.001/CNTG/FLEXO/2026', 'Probiomax', '500 ml', 2],
          ['PO.002/CNTG/FLEXO/2026', 'Maxicure', '500 ml', 5],
        ],
      ],
    ],
  )
  await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const after = await readyBatches(admin)
  assert.equal(after.count, 1)
  assert.deepEqual(after.batches[0]?.pos.map(item => item.id), [po.id])
  assert.equal((await readyBatches(superadminCtx)).count, 1)
})

test('data halaman Pengiriman: Admin mendapat data pengirim, Superadmin mendapat daftar produsen aktif', async () => {
  const { admin, superadminCtx, po } = await shippingSetup()
  await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  const own = await shippingPage(admin)
  assert.equal(own.ready.count, 1)
  assert.equal(own.shipments.length, 1)
  assert.deepEqual(own.sender?.contact, TEST_SENDER)
  assert.equal(own.recipient.recipient?.name, 'Gudang Uji')
  assert.deepEqual(own.producers, [])
  assert.equal(own.lastDelivery, null)
  await createProducer('NONA', 'Produsen Nonaktif', 'inactive')
  const all = await shippingPage(superadminCtx)
  assert.equal(all.sender, null)
  assert.deepEqual(
    all.producers.map(item => item.name),
    ['Cantiga'],
  )
})

test('surat jalan Siap jalan tetap ada di daftar walau ada lebih dari 200 surat jalan yang lebih baru', async () => {
  const { admin, po } = await shippingSetup()
  const { shipment } = await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  const [record] = await db().select().from(shipments).where(eq(shipments.id, shipment.id))
  assert.ok(record)
  await db()
    .insert(shipments)
    .values(
      Array.from({ length: 200 }, (_, at) => ({
        ...record,
        id: newId(),
        number: `SJ/UJI/${at + 1}`,
        seq: record.seq + at + 1,
        status: 'batal' as const,
        printedAt: new Date(record.printedAt.getTime() + (at + 1) * 60_000),
      })),
    )
  const rows = await listShipments(admin)
  assert.equal(rows.length, 201)
  assert.equal(rows.at(-1)?.id, shipment.id)
  assert.equal(rows.at(-1)?.status, 'siap_jalan')
})
