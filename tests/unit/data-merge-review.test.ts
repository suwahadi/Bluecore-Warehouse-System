import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MergeReview, withChoice, type MergeReviewData } from '@/app/data/merge-review'

const CASE_PROBLEM = 'Nomor PO.001/cntg/FLEXO/2026 sudah ada sebagai PO.001/CNTG/FLEXO/2026. Samakan huruf besar-kecilnya di file.'

const review = (problems: string[]): MergeReviewData => ({
  id: 'impor-1',
  source: 'po',
  label: 'MASTER PO.xlsm',
  rowCount: 3,
  expiresAt: new Date('2026-12-03T08:00:00Z'),
  summary: '1 baru, 0 berubah, 0 hilang',
  totals: { added: 1, changed: 0, removed: 0 },
  added: [{ key: 'baru', label: 'PO.900/CNTG/FLEXO/2026', value: 'Probiomax 100 ml' }],
  changed: [],
  removed: [],
  problems,
  warnings: [],
  tabs: { read: [{ name: 'PO Cantiga', orders: 3 }], skipped: [] },
  merge: {
    same: 1,
    missingColumns: [],
    conflicts: [{ key: 'k1', number: 'PO.002/CNTG/FLEXO/2026', label: 'PO.002/CNTG/FLEXO/2026 · Probiomax 500 ml', changes: [{ label: 'Qty', before: '375', after: '400' }], locked: null, notes: [] }],
  },
})

const render = (problems: string[]): string =>
  renderToStaticMarkup(createElement(MergeReview, { review: review(problems), replace: new Set<string>(), busy: false, onReplace: () => undefined, onChoose: () => undefined, onCancel: () => undefined, onContinue: () => undefined }))

test('layar gabung menampilkan banner Perubahan Belum Bisa Disimpan paling atas', () => {
  const markup = render([CASE_PROBLEM])
  assert.match(markup, /^<section class="ds-merge"><div role="alert" class="sa-error save-problems"><p class="save-problems-title"><svg[^>]*>.*?<\/svg>Perubahan Belum Bisa Disimpan<\/p>/)
  assert.ok(markup.indexOf(CASE_PROBLEM) > markup.indexOf('Perubahan Belum Bisa Disimpan'))
  assert.ok(markup.indexOf('Perubahan Belum Bisa Disimpan') < markup.indexOf('Impor Master PO: menambah PO'))
})

test('layar gabung tanpa masalah tidak menampilkan blok galat', () => {
  assert.ok(!render([]).includes('role="alert"'))
})

test('pilihan Ganti per PO menghasilkan himpunan baru tanpa mengubah yang lama, dan tetap sama bila tidak berubah', () => {
  const before = new Set(['k1'])
  const added = withChoice(before, 'k2', true)
  assert.deepEqual([...added].sort(), ['k1', 'k2'])
  assert.deepEqual([...before], ['k1'])
  assert.deepEqual([...withChoice(added, 'k1', false)], ['k2'])
  assert.equal(withChoice(before, 'k1', true), before)
  assert.equal(withChoice(before, 'k9', false), before)
})

test('baris layar gabung menandai Ganti untuk PO yang dipilih', () => {
  const markup = renderToStaticMarkup(createElement(MergeReview, { review: review([]), replace: new Set(['k1']), busy: false, onReplace: () => undefined, onChoose: () => undefined, onCancel: () => undefined, onContinue: () => undefined }))
  assert.match(markup, /<input type="radio" name="m-0" checked=""\/> Ganti/)
})

