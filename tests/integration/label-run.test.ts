import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { cartonBarcode14, parseCartonBarcode14 } from '@/domain/po/barcode'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents, cartonPrints, cartons, productionJobs } from '@/server/db/schema'
import { newId } from '@/server/security'
import { openCarton } from '@/server/services/packing-service'
import { purchaseOrderDetail } from '@/server/services/po-service'
import { printLabels } from '@/server/services/production-service'
import { clonePo, jobIdOf } from '../support/issues'
import { PACKING_NOW as NOW, packingSetup } from '../support/packing'
import { auditCount, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000042', ip: '10.0.0.42', userAgent: 'integration-test' }

const barcodeAt = (batch: number, index: number, serial = 1): string => cartonBarcode14({ manufacturerNo: 2, serial, issuedYear: '2026', batch, index })

const jobLabels = async (jobId: string) => {
  const [job] = await db().select({ labelYear: productionJobs.labelYear, labelBatch: productionJobs.labelBatch, labelSuffix: productionJobs.labelSuffix }).from(productionJobs).where(eq(productionJobs.id, jobId))
  return job
}

const occupyBarcode = async (jobId: string, userId: string, barcode: string): Promise<void> => {
  const cartonId = newId()
  await db().insert(cartons).values({ id: cartonId, jobId, index: 900, code: 'LAMA-26-0001-900', barcode, createdAt: NOW })
  await db().insert(cartonPrints).values({ id: newId(), cartonId, runId: newId(), printedAt: NOW, printedBy: userId, barcode })
}

test('PO 2027 yang terbit Desember 2026 mencetak tahun 27 dan menyimpannya', async () => {
  const { admin, po } = await packingSetup()
  const next = await clonePo(po.id, 'PO.0001/CNTG/FLEXO/2027', '2026-12-28')
  const { stickers } = await printLabels(admin, next.id, { from: 1, to: 2 }, meta, NOW)
  assert.equal(parseCartonBarcode14(stickers[0]!.barcode!)?.yy, '27')
  assert.equal(stickers[0]!.code, 'CNTG-27-0001-001')
  assert.deepEqual(await jobLabels(next.jobId), { labelYear: 2027, labelBatch: 1, labelSuffix: 1 })
  const stored = await db().select({ barcode: cartons.barcode }).from(cartons).where(eq(cartons.jobId, next.jobId)).orderBy(cartons.index)
  assert.deepEqual(stored.map(row => row.barcode), stickers.map(sticker => sticker.barcode))
  assert.equal(await auditCount('po.barcode_shifted'), 0)
})

test('PO 2026 yang terbit Januari 2027 dan PO 2027 dengan nomor urut sama: barcode dan kode kardusnya berbeda', async () => {
  const { admin, po } = await packingSetup()
  const late = await clonePo(po.id, 'PO.0011/CNTG/FLEXO/2026', '2027-01-05')
  const next = await clonePo(po.id, 'PO.0011/CNTG/FLEXO/2027', '2027-01-06')
  const printed = await Promise.all([late, next].map(async ({ id }) => (await printLabels(admin, id, { from: 1, to: 3 }, meta, NOW)).stickers))
  assert.deepEqual(printed.map(stickers => parseCartonBarcode14(stickers[0]!.barcode!)?.yy), ['26', '27'])
  assert.equal(new Set(printed.flat().map(sticker => sticker.barcode)).size, 6)
  assert.equal(new Set(printed.flat().map(sticker => sticker.code)).size, 6)
  assert.equal(await auditCount('po.barcode_shifted'), 0)
})

test('PO yang tercetak sebagian sebelum rilis meneruskan tahun dan batch lama', async () => {
  const { admin, po } = await packingSetup()
  const next = await clonePo(po.id, 'PO.0009/CNTG/FLEXO/2027', '2026-12-28')
  await db().update(productionJobs).set({ labelYear: 2026, labelBatch: 1, labelSuffix: 1 }).where(eq(productionJobs.id, next.jobId))
  const { stickers } = await printLabels(admin, next.id, { from: 3, to: 3 }, meta, NOW)
  assert.deepEqual([stickers[0]!.barcode, stickers[0]!.code], [barcodeAt(1, 3, 9), 'CNTG-26-0009-003'])
})

test('barcode yang sudah dipakai digeser tanpa pesan, tercatat, dan scan membuka kardus yang benar', async () => {
  const { admin, staff, po } = await packingSetup()
  const next = await clonePo(po.id, 'PO.0005/CNTG/FLEXO/2026')
  await occupyBarcode(await jobIdOf(po.number), admin.userId, barcodeAt(1, 2, 5))
  const preview = await purchaseOrderDetail(admin, next.id, NOW)
  const { stickers } = await printLabels(admin, next.id, { from: 1, to: 3 }, meta, NOW)
  assert.deepEqual(stickers.map(sticker => sticker.barcode), [1, 2, 3].map(index => barcodeAt(2, index, 5)))
  assert.deepEqual(preview.job?.cartons.slice(0, 3).map(carton => carton.barcode), stickers.map(sticker => sticker.barcode))
  assert.equal(stickers[0]!.bn, 'PX/2/261117-01')
  const [shift] = await db().select({ after: auditEvents.after }).from(auditEvents).where(eq(auditEvents.action, 'po.barcode_shifted'))
  assert.deepEqual(shift?.after, { number: 'PO.0005/CNTG/FLEXO/2026', producer: 'Cantiga', batch: 2, from: 1, suffix: 1 })
  const opened = await openCarton(staff, { text: stickers[0]!.barcode! }, meta, NOW)
  assert.deepEqual([opened.carton.number, opened.carton.index], ['PO.0005/CNTG/FLEXO/2026', 1])
})

test('cetak kedua PO yang sama memakai batch yang sudah tersimpan dan tidak dicatat lagi', async () => {
  const { admin, po } = await packingSetup()
  const next = await clonePo(po.id, 'PO.001/CNTG/AGRO/2026')
  const first = await printLabels(admin, next.id, { from: 1, to: 1 }, meta, NOW)
  const second = await printLabels(admin, next.id, { from: 2, to: 2 }, meta, NOW)
  assert.deepEqual([first.stickers[0]!.barcode, second.stickers[0]!.barcode], [barcodeAt(2, 1), barcodeAt(2, 2)])
  assert.deepEqual([first.stickers[0]!.code, second.stickers[0]!.code], ['CNTG-26-0001-001-2', 'CNTG-26-0001-002-2'])
  assert.equal(await auditCount('po.barcode_shifted'), 1)
})

test('dua PO berebut barcode yang sama bersamaan: keduanya tercetak dan semua barcode berbeda', async () => {
  const { admin, po } = await packingSetup()
  const a = await clonePo(po.id, 'PO.0007/CNTG/FLEXO/2026')
  const b = await clonePo(po.id, 'PO.0007/CNTG/AGRO/2026')
  const results = await Promise.all([printLabels(admin, a.id, { from: 1, to: 3 }, meta, NOW), printLabels(admin, b.id, { from: 1, to: 3 }, meta, NOW)])
  assert.equal(new Set(results.flatMap(result => result.stickers.map(sticker => sticker.barcode))).size, 6)
  assert.equal(new Set(results.flatMap(result => result.stickers.map(sticker => sticker.code))).size, 6)
})
