import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BATCH_SHEETS, batchSheetPlan, defaultBatchSize } from '@/domain/po/batch-sheet'

test('lembar Tom & Jerry: ukuran bawaan dari kemasan', () => {
  assert.equal(defaultBatchSize('500 ml'), 'besar')
  assert.equal(defaultBatchSize('1 L'), 'besar')
  assert.equal(defaultBatchSize('100 ml'), 'kecil')
  assert.equal(defaultBatchSize('55 gr'), 'kecil')
  assert.equal(BATCH_SHEETS.kecil.label, 'Kecil 20 × 8 mm (Tom & Jerry No. 112, 144 per lembar)')
  assert.equal(BATCH_SHEETS.besar.label, 'Besar 38 × 13 mm (Tom & Jerry No. 109, 55 per lembar)')
})

test('mulai dari label ke-n mengisi sisa lembar lalu lanjut ke lembar berikutnya', () => {
  const plan = batchSheetPlan(60, 52, BATCH_SHEETS.besar, BATCH_SHEETS.besar.layout)
  assert.deepEqual([plan.perSheet, plan.sheets, plan.stickers.length], [55, 3, 60])
  const first = plan.stickers[0]
  assert.deepEqual([first?.sheet, first?.slot], [0, 51])
  assert.ok(Math.abs((first?.x ?? 0) - 44.5) < 1e-9 && Math.abs((first?.y ?? 0) - 146.9) < 1e-9)
  assert.deepEqual([plan.stickers[4]?.sheet, plan.stickers[4]?.slot], [1, 0])
})
