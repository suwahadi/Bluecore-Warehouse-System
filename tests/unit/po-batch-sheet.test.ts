import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BATCH_SHEETS, batchFontSize, batchPrintPages, batchSheetPlan, defaultBatchSize, layoutOf, type BatchSize, type CutMode } from '@/domain/po/batch-sheet'

test('lembar Tom & Jerry: ukuran bawaan dari kemasan', () => {
  assert.equal(defaultBatchSize('500 ml'), 'besar')
  assert.equal(defaultBatchSize('1 L'), 'besar')
  assert.equal(defaultBatchSize('100 ml'), 'kecil')
  assert.equal(defaultBatchSize('55 gr'), 'kecil')
  assert.equal(BATCH_SHEETS.tj.kecil.label, 'Kecil 20 × 8 mm (Tom & Jerry No. 112, 144 per lembar)')
  assert.equal(BATCH_SHEETS.tj.besar.label, 'Besar 38 × 13 mm (Tom & Jerry No. 109, 55 per lembar)')
})

test('mulai dari label ke-n mengisi sisa lembar lalu lanjut ke lembar berikutnya', () => {
  const plan = batchSheetPlan(60, 52, BATCH_SHEETS.tj.besar, BATCH_SHEETS.tj.besar.layout)
  assert.deepEqual([plan.perSheet, plan.sheets, plan.stickers.length], [55, 3, 60])
  const first = plan.stickers[0]
  assert.deepEqual([first?.sheet, first?.slot], [0, 51])
  assert.ok(Math.abs((first?.x ?? 0) - 44.5) < 1e-9 && Math.abs((first?.y ?? 0) - 146.9) < 1e-9)
  assert.deepEqual([plan.stickers[4]?.sheet, plan.stickers[4]?.slot], [1, 0])
})

test('lembar A3: grid di tengah lembar, 480 dan 156 per lembar', () => {
  const { kecil, besar } = BATCH_SHEETS.a3
  assert.deepEqual([kecil.sheet, kecil.w, kecil.h, kecil.pt, kecil.layout.cols, kecil.layout.rows, kecil.layout.marginLeft, kecil.layout.marginTop, kecil.layout.gapX, kecil.layout.gapY], [{ w: 297, h: 420 }, 20, 8, 4.8, 12, 40, 17.5, 11, 2, 2])
  assert.deepEqual([besar.w, besar.h, besar.pt, besar.layout.cols, besar.layout.rows, besar.layout.marginLeft, besar.layout.marginTop], [38, 13, 9.2, 6, 26, 29.5, 16])
  assert.deepEqual([kecil.name, kecil.label, besar.label], ['Lembar A3 (diecut)', 'Kecil 20 × 8 mm (A3, 480 per lembar)', 'Besar 38 × 13 mm (A3, 156 per lembar)'])
  assert.equal(BATCH_SHEETS.tj.kecil.label, 'Kecil 20 × 8 mm (Tom & Jerry No. 112, 144 per lembar)')
})

test('halaman cetak A3: jumlah halaman dan garis diecut per susunan', () => {
  const pages = (size: BatchSize, cutMode: CutMode, count = 1000, startAt = 1) =>
    batchPrintPages({ sheet: BATCH_SHEETS.a3[size], layout: BATCH_SHEETS.a3[size].layout, startAt, labels: { bn: 'PX/2/261117-01', ed: '17/11/28', count }, cutMode, diecut: true })
  assert.deepEqual(pages('kecil', 'halaman').map(page => page.kind), ['label', 'label', 'label', 'diecut'])
  assert.deepEqual([pages('besar', 'halaman').length, pages('kecil', 'satu').length, pages('besar', 'satu').length], [8, 3, 7])
  assert.deepEqual([pages('kecil', 'halaman', 200, 400).filter(page => page.kind === 'label').length, pages('besar', 'halaman', 200, 400).filter(page => page.kind === 'label').length], [2, 4])
  const cut = pages('kecil', 'halaman').at(-1)
  assert.deepEqual([cut?.slots.length, cut?.cuts.length, pages('kecil', 'halaman')[0]?.cuts.length], [0, 480, 0])
  const one = pages('kecil', 'satu', 10, 5)
  assert.deepEqual([one.length, one[0]?.slots.length, one[0]?.cuts.length, one[0]?.cuts[0]], [1, 10, 10, { x: 105.5, y: 11 }])
})

test('cetak uji: satu halaman bernomor tanpa garis diecut', () => {
  const pages = batchPrintPages({ sheet: BATCH_SHEETS.a3.kecil, layout: BATCH_SHEETS.a3.kecil.layout, startAt: 1, labels: null, cutMode: 'halaman', diecut: true })
  assert.deepEqual([pages.length, pages[0]?.slots.length, pages[0]?.cuts.length, pages[0]?.slots[479]?.number], [1, 480, 0, 480])
})

test('kalibrasi tersimpan hanya berlaku untuk Tom & Jerry', () => {
  const saved = { kecil: { ...BATCH_SHEETS.tj.kecil.layout, marginLeft: 9 } }
  assert.deepEqual([layoutOf('a3', 'kecil', saved).marginLeft, layoutOf('tj', 'kecil', saved).marginLeft, layoutOf('tj', 'besar', saved).marginLeft], [17.5, 9, 3.3])
})

test('huruf stiker batch mengecil hanya untuk BN yang lebih panjang dari 17 karakter', () => {
  const { kecil, besar } = BATCH_SHEETS.a3
  for (const bn of ['PX/2/261117-01', 'KIHK/2/270105-01', 'SSTKC/2/270105-01', 'EEDMH/8/270105-01']) assert.deepEqual([batchFontSize(kecil, bn), batchFontSize(besar, bn)], [4.8, 9.2], bn)
  assert.ok(Math.abs(batchFontSize(kecil, 'EEATCP/8/270105-01') - (4.8 * 17) / 18) < 1e-9)
  assert.ok(Math.abs(batchFontSize(besar, 'EEATCP/8/270105-01') - (9.2 * 17) / 18) < 1e-9)
})
