import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MergeReview, withChoice, type MergeReviewData } from '@/app/data/merge-review'

const CASE_PROBLEM = 'Nomor PO.001/CNTG/FLEXO/2026 dan PO.1/CNTG/AGRO/2026 menghasilkan kode kardus yang sama'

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
    deleted: [],
    conflicts: [{ key: 'k1', number: 'PO.002/CNTG/FLEXO/2026', label: 'PO.002/CNTG/FLEXO/2026 · Probiomax 500 ml', changes: [{ label: 'Qty', before: '375', after: '400' }], locked: null, notes: [] }],
  },
})

const withDeleted = (deleted: string[]): MergeReviewData => {
  const base = review([])
  return { ...base, merge: { ...base.merge, deleted } }
}

const renderDeleted = (deleted: string[], includeDeleted: boolean): string =>
  renderToStaticMarkup(
    createElement(MergeReview, { review: withDeleted(deleted), replace: new Set<string>(), includeDeleted, busy: false, onIncludeDeleted: () => undefined, onReplace: () => undefined, onChoose: () => undefined, onCancel: () => undefined, onContinue: () => undefined }),
  )

const render = (problems: string[]): string =>
  renderToStaticMarkup(createElement(MergeReview, { review: review(problems), replace: new Set<string>(), includeDeleted: false, busy: false, onIncludeDeleted: () => undefined, onReplace: () => undefined, onChoose: () => undefined, onCancel: () => undefined, onContinue: () => undefined }))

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
  const markup = renderToStaticMarkup(createElement(MergeReview, { review: review([]), replace: new Set(['k1']), includeDeleted: false, busy: false, onIncludeDeleted: () => undefined, onReplace: () => undefined, onChoose: () => undefined, onCancel: () => undefined, onContinue: () => undefined }))
  assert.match(markup, /<input type="radio" name="m-0" checked=""\/> Ganti/)
})


test('PO yang pernah dihapus ditanyakan, nomornya disebut, dan pilihan awalnya tidak ditambah', () => {
  const markup = renderDeleted(['PO.0047/CNTG/FLEXO/2026', 'PO.0048/CNTG/FLEXO/2026'], false)
  assert.match(markup, /2 PO pernah dihapus, tambahkan lagi\?/)
  assert.ok(markup.includes('PO.0047/CNTG/FLEXO/2026, PO.0048/CNTG/FLEXO/2026'))
  assert.match(markup, /<input type="checkbox"\/>/)
  assert.match(renderDeleted(['PO.0047/CNTG/FLEXO/2026'], true), /<input type="checkbox" checked=""\/>/)
  assert.doesNotMatch(renderDeleted([], false), /pernah dihapus/)
})
