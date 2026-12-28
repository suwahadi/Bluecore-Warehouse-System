import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq, sql } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { producers, shipments } from '@/server/db/schema'
import { listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { decideReprint, pendingReprints, shipmentReprints } from '@/server/services/reprint-service'
import { cancelShipment, reprintShipment, requestShipmentReprint } from '@/server/services/shipment-actions-service'
import { deliverShipment, shipmentFile } from '@/server/services/shipment-delivery-service'
import { listShipments, printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { contextOf, PACKING_NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { confirmStepUp, signedIn } from './flows'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000024', ip: '10.0.0.24', userAgent: 'integration-test' }
const SHIPMENT_MISSING = 'Surat jalan tidak tersedia atau sudah dibatalkan.'
const NOT_APPROVED = 'Cetak ulang belum disetujui Superadmin.'
const NOT_RELATED = 'Pembatalan hanya dapat dilakukan Admin produsen terkait.'

const freshSetup = async () => {
  const setup = await shippingSetup()
  await confirmStepUp(setup.adminCookie)
  const admin = await contextOf(setup.adminCookie)
  const printed = await printShipment(admin, { poIds: [setup.po2.id], note: null }, meta, PACKING_NOW)
  const cartonIds = (await shipmentDetail(admin, printed.shipment.id)).pos[0]?.cartons.map(carton => carton.id) ?? []
  return { ...setup, admin, shipment: printed.shipment, sheet: printed.sheet, cartonIds }
}

const cartonRows = async (admin: Parameters<typeof purchaseOrderDetail>[0], poId: string) =>
  ((await purchaseOrderDetail(admin, poId, PACKING_NOW)).job?.cartons ?? []).map(row => [row.index, row.status, row.shipment])

const requestStatus = async (admin: Parameters<typeof shipmentReprints>[0], id: string) => (await shipmentReprints(admin)).find(item => item.id === id)?.status

test('batal Siap jalan: kardus kembali Selesai packing, nomor tetap, pengajuan disetujui menjadi batal', async () => {
  const { admin, po2, superadminCtx, shipment } = await freshSetup()
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'kertas sobek' }, meta, PACKING_NOW)
  await decideReprint(superadminCtx, request.id, { version: request.version, approve: true, note: '' }, meta, PACKING_NOW)
  const result = await cancelShipment(admin, shipment.id, { version: shipment.version, reason: 'salah pilih PO' }, meta, PACKING_NOW)
  assert.equal(result.outcome, 'cancelled')
  assert.equal(result.shipment.cancelled?.reason, 'salah pilih PO')
  assert.deepEqual(
    await cartonRows(admin, po2.id),
    [1, 2, 3, 4, 5].map(index => [index, 'Selesai packing', null]),
  )
  assert.deepEqual(
    (await listShipments(admin)).map(row => [row.number, row.status]),
    [['SJ/CNTG/11-2026/001', 'batal']],
  )
  assert.equal(await requestStatus(admin, request.id), 'batal')
  const next = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  assert.equal(next.shipment.number, 'SJ/CNTG/11-2026/002')
})

test('batal validasi lalu batal surat jalan; pengajuan tidak disentuh saat batal validasi', async () => {
  const { admin, po2, shipment, cartonIds } = await freshSetup()
  const delivered = await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, PACKING_NOW)
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'arsip hilang' }, meta, PACKING_NOW)
  const first = await cancelShipment(admin, shipment.id, { version: delivered.shipment.version, reason: 'kardus salah hitung' }, meta, PACKING_NOW)
  assert.equal(first.outcome, 'unvalidated')
  assert.equal(first.shipment.status, 'siap_jalan')
  assert.equal(first.shipment.delivered, null)
  assert.deepEqual(
    await cartonRows(admin, po2.id),
    [1, 2, 3, 4, 5].map(index => [index, 'Siap jalan', shipment.number]),
  )
  assert.equal(await requestStatus(admin, request.id), 'menunggu')
  const fileId = first.shipment.files[0]?.id ?? ''
  assert.equal(first.shipment.files[0]?.current, false)
  assert.deepEqual((await shipmentFile(admin, shipment.id, fileId, meta)).bytes, PDF_BYTES)
  const second = await cancelShipment(admin, shipment.id, { version: first.shipment.version, reason: 'surat jalan diganti' }, meta, PACKING_NOW)
  assert.equal(second.outcome, 'cancelled')
  assert.equal(await requestStatus(admin, request.id), 'batal')
})

test('batal validasi tidak menyentuh kardus tidak_ikut yang sudah masuk surat jalan lain', async () => {
  const { admin, po2, shipment, cartonIds } = await freshSetup()
  const delivered = await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds: cartonIds.slice(0, 3), note: null, files: [{ name: 'surat.pdf', bytes: PDF_BYTES }] }, meta, PACKING_NOW)
  const second = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const reopened = await cancelShipment(admin, shipment.id, { version: delivered.shipment.version, reason: 'validasi keliru' }, meta, PACKING_NOW)
  assert.deepEqual(reopened.shipment.cartons, { printed: 5, delivered: 0, open: 3, withdrawn: 0 })
  assert.deepEqual(await cartonRows(admin, po2.id), [
    [1, 'Siap jalan', shipment.number],
    [2, 'Siap jalan', shipment.number],
    [3, 'Siap jalan', shipment.number],
    [4, 'Siap jalan', second.shipment.number],
    [5, 'Siap jalan', second.shipment.number],
  ])
})

test('batal butuh password, alasan, dan Admin produsen terkait', async () => {
  const { admin, shipment, superadminCtx } = await freshSetup()
  const stale = { ...admin, stepUpUntil: null }
  await assert.rejects(cancelShipment(stale, shipment.id, { version: shipment.version, reason: 'salah pilih' }, meta, PACKING_NOW), (error: unknown) => error instanceof AppError && error.code === 'STEP_UP_REQUIRED')
  await assert.rejects(cancelShipment(admin, shipment.id, { version: shipment.version, reason: 'ab' }, meta, PACKING_NOW), { message: 'Isi alasan pembatalan.' })
  const otherId = await createProducer('LAIN', 'Produsen Lain')
  const otherAccount = await signedIn('admin', 'Admin Lain', otherId)
  await confirmStepUp(otherAccount.cookie)
  const other = await contextOf(otherAccount.cookie)
  await assert.rejects(cancelShipment(other, shipment.id, { version: shipment.version, reason: 'salah pilih' }, meta, PACKING_NOW), { message: NOT_RELATED })
  await assert.rejects(cancelShipment(superadminCtx, shipment.id, { version: shipment.version, reason: 'salah pilih' }, meta, PACKING_NOW), { message: NOT_RELATED })
})

test('cetak ulang sekali per persetujuan, isi sama walau data pengirim berubah', async () => {
  const { admin, cantigaId, superadminCtx, shipment, sheet } = await freshSetup()
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'kertas basah' }, meta, PACKING_NOW)
  assert.equal(request.label, `Surat jalan ${shipment.number}`)
  assert.equal(request.kind, 'sj')
  await assert.rejects(reprintShipment(admin, shipment.id, { requestId: request.id }, meta, PACKING_NOW), { message: NOT_APPROVED })
  await decideReprint(superadminCtx, request.id, { version: request.version, approve: true, note: '' }, meta, PACKING_NOW)
  await db().update(producers).set({ sjAddress: 'Jl. Contoh No. 9, Depok' }).where(eq(producers.id, cantigaId))
  const reprinted = await reprintShipment(admin, shipment.id, { requestId: request.id }, meta, PACKING_NOW)
  assert.deepEqual(reprinted.sheet, sheet)
  await assert.rejects(reprintShipment(admin, shipment.id, { requestId: request.id }, meta, PACKING_NOW), { message: NOT_APPROVED })
  assert.equal(await requestStatus(admin, request.id), 'dipakai')
})

test('cetak ulang ditolak untuk surat jalan batal, pengajuan ganda ditolak', async () => {
  const { admin, superadminCtx, shipment } = await freshSetup()
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'kertas basah' }, meta, PACKING_NOW)
  await assert.rejects(requestShipmentReprint(admin, shipment.id, { reason: 'kertas basah lagi' }, meta, PACKING_NOW), { message: 'Permintaan cetak ulang ini sudah ada dan belum dipakai.' })
  await assert.rejects(requestShipmentReprint(admin, shipment.id, { reason: 'ab' }, meta, PACKING_NOW), { message: 'Isi alasan cetak ulang.' })
  await assert.rejects(requestShipmentReprint(superadminCtx, shipment.id, { reason: 'kertas basah' }, meta, PACKING_NOW), { message: 'Cetak ulang diajukan Admin produsen.' })
  await decideReprint(superadminCtx, request.id, { version: request.version, approve: true, note: '' }, meta, PACKING_NOW)
  await cancelShipment(admin, shipment.id, { version: shipment.version, reason: 'salah pilih PO' }, meta, PACKING_NOW)
  await assert.rejects(requestShipmentReprint(admin, shipment.id, { reason: 'kertas basah' }, meta, PACKING_NOW), { message: SHIPMENT_MISSING })
  await assert.rejects(reprintShipment(admin, shipment.id, { requestId: request.id }, meta, PACKING_NOW), { message: SHIPMENT_MISSING })
})

test('pengajuan surat jalan tidak memengaruhi penanda dan daftar pengajuan PO', async () => {
  const { admin, po2, superadminCtx, shipment } = await freshSetup()
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'kertas sobek' }, meta, PACKING_NOW)
  await decideReprint(superadminCtx, request.id, { version: request.version, approve: true, note: '' }, meta, PACKING_NOW)
  const listed = (await listPurchaseOrders(admin, PACKING_NOW)).find(item => item.id === po2.id)
  assert.equal(listed?.reprintOk, false)
  const detail = await purchaseOrderDetail(admin, po2.id, PACKING_NOW)
  assert.ok(!detail.reprints.some(item => item.kind === 'sj'))
})

test('pengajuan menunggu yang ditutup karena batal tidak dihitung di Beranda dan tidak bisa diputuskan', async () => {
  const { admin, superadminCtx, shipment } = await freshSetup()
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'kertas sobek' }, meta, PACKING_NOW)
  assert.ok((await pendingReprints(superadminCtx, 'menunggu')).some(item => item.id === request.id))
  await cancelShipment(admin, shipment.id, { version: shipment.version, reason: 'salah pilih PO' }, meta, PACKING_NOW)
  assert.equal(await requestStatus(admin, request.id), 'batal')
  assert.ok(!(await pendingReprints(superadminCtx, 'menunggu')).some(item => item.id === request.id))
  await assert.rejects(decideReprint(superadminCtx, request.id, { version: request.version + 1, approve: true, note: '' }, meta, PACKING_NOW), { message: 'Permintaan ini sudah diputuskan.' })
})

test('daftar pengajuan surat jalan per peran', async () => {
  const { admin, shipment, superadminCtx } = await freshSetup()
  const request = await requestShipmentReprint(admin, shipment.id, { reason: 'kertas sobek' }, meta, PACKING_NOW)
  const own = await shipmentReprints(admin)
  assert.deepEqual(
    own.map(item => [item.id, item.shipmentId]),
    [[request.id, shipment.id]],
  )
  assert.equal((await shipmentReprints(superadminCtx)).length, 1)
  const otherId = await createProducer('LAIN', 'Produsen Lain')
  const other = await contextOf((await signedIn('admin', 'Admin Lain', otherId)).cookie)
  assert.deepEqual(await shipmentReprints(other), [])
})

test('galat sesudah batal tercatat membatalkan semuanya: surat jalan tetap Siap jalan', async () => {
  const { admin, shipment } = await freshSetup()
  await db().update(shipments).set({ sheet: sql`json_object()` }).where(eq(shipments.id, shipment.id))
  await assert.rejects(cancelShipment(admin, shipment.id, { version: shipment.version, reason: 'uji galat sesudah batal' }, meta, PACKING_NOW))
  const [record] = await db().select({ status: shipments.status, version: shipments.version }).from(shipments).where(eq(shipments.id, shipment.id))
  assert.deepEqual(record, { status: 'siap_jalan', version: shipment.version })
})
