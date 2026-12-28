import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { LotInput } from '@/domain/po/lots'
import type { RequestMeta } from '@/server/audit'
import { closeCarton, openCarton, retargetCarton } from '@/server/services/packing-service'
import { createPurchaseOrder, deletePurchaseOrder, rejectPurchaseOrder } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { PACKING_NOW as NOW, packingSetup, recordingFor } from '../support/packing'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000046', ip: '10.0.0.46', userAgent: 'integration-test' }

const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]
const REJECTED = 'Stiker ini dari PO yang sudah di-reject. Pakai label baru.'
const DELETED = 'PO ini sudah dihapus Superadmin'

const rejectedSetup = async () => {
  const setup = await packingSetup()
  await rejectPurchaseOrder(setup.superadminCtx, setup.po.id, { issue: 1, reason: 'barang ditarik', issued: '2026-11-18', deadline: '2026-12-10', product: null }, meta, NOW)
  return { ...setup, old: setup.printed[0]! }
}

const reprintedSetup = async () => {
  const setup = await rejectedSetup()
  await saveLots(setup.admin, setup.po.id, ONE_BATCH, meta, NOW)
  await printBatchLabels(setup.admin, setup.po.id, { size: 'besar' }, meta, NOW)
  const { stickers: fresh } = await printLabels(setup.admin, setup.po.id, { from: 1, to: 3 }, meta, NOW)
  return { ...setup, fresh }
}

test('stiker lama ditolak lewat barcode maupun kode internal, sebelum dan sesudah label baru dicetak', async () => {
  const { staff, old } = await rejectedSetup()
  for (const text of [old.barcode!, old.code]) await assert.rejects(openCarton(staff, { text }, meta, NOW), { message: REJECTED })
})

test('barcode NOMOR PO dan stiker baru membuka terbitan aktif', async () => {
  const { staff, po, fresh, old } = await reprintedSetup()
  await assert.rejects(openCarton(staff, { text: old.barcode! }, meta, NOW), { message: REJECTED })
  const opened = await openCarton(staff, { text: po.number }, meta, NOW)
  assert.deepEqual([opened.carton.code, opened.carton.barcode], [fresh[0]!.code, fresh[0]!.barcode])
})

test('stiker lama saat kardus terbitan baru terbuka: pesan menyebut reject', async () => {
  const { staff, old, fresh, printed } = await reprintedSetup()
  const opened = await openCarton(staff, { text: fresh[0]!.barcode! }, meta, NOW)
  assert.deepEqual(new Set(opened.carton.rejectedLabels), new Set(printed.flatMap(sticker => [sticker.barcode!, sticker.code])))
  for (const labelText of [old.barcode!, old.code]) {
    await assert.rejects(retargetCarton(staff, opened.carton.id, { openId: opened.openId, labelText }, meta, NOW), { message: REJECTED })
    const closing = { scanned: fresh[0]!.qty, weightGrams: 12550, recording: recordingFor(opened.carton, NOW), labelText, weightConfirmation: null }
    await assert.rejects(closeCarton(staff, opened.carton.id, opened.openId, closing, meta, NOW), { message: REJECTED })
  }
})

test('PO yang belum pernah di-reject tidak membawa daftar stiker lama', async () => {
  const { staff, printed } = await packingSetup()
  assert.deepEqual((await openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW)).carton.rejectedLabels, [])
})

test('PO yang dihapus: stiker dan nomor PO dijawab sudah dihapus', async () => {
  const { superadminCtx, staff, po, printed } = await packingSetup()
  await deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah unggah' }, meta, NOW)
  for (const text of [printed[0]!.barcode!, printed[0]!.code, po.number]) await assert.rejects(openCarton(staff, { text }, meta, NOW), { message: DELETED })
})

test('PO yang dihapus lalu dibuat lagi dengan data berbeda: stiker lamanya tetap dijawab sudah dihapus', async () => {
  const { superadminCtx, staff, cantigaId, po, printed } = await packingSetup()
  await deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah unggah' }, meta, NOW)
  await createPurchaseOrder(superadminCtx, { producerId: cantigaId, number: po.number, issued: po.issued, planned: '', deadline: po.deadline, ean13: po.ean13!, qty: 390 }, null, meta, NOW)
  await assert.rejects(openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW), { message: DELETED })
  await assert.rejects(openCarton(staff, { text: po.number }, meta, NOW), { message: `PO ${po.number} tidak ditemukan atau labelnya belum disiapkan admin.` })
})

test('di-reject lalu dihapus: tiap stiker dijawab menurut terbitannya', async () => {
  const { superadminCtx, staff, po, old, fresh } = await reprintedSetup()
  await deletePurchaseOrder(superadminCtx, po.id, { reason: 'dibatalkan pembeli' }, meta, NOW)
  await assert.rejects(openCarton(staff, { text: old.barcode! }, meta, NOW), { message: REJECTED })
  await assert.rejects(openCarton(staff, { text: fresh[0]!.barcode! }, meta, NOW), { message: DELETED })
})
