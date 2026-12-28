import '../support/stylesheets'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { RejectForm, rejectBody, rejectPreview, type RejectSubject } from '@/app/po/po-reject-dialog'
import type { PoFormOptions } from '@/server/services/po-service'

const noop = () => undefined

const MAXOIL = '8991001000013'
const PROBIOMAX = '8991002050020'
const UNKNOWN_BOX = '8991009000019'

const product = (ean13: string, name: string, size: string, perBox: number | null) => ({
  ean13,
  label: `${name} ${size} · ${ean13}`,
  name,
  size,
  code: 'MO',
  perBox,
  box: perBox ? 'Kardus L' : null,
  disabledReason: perBox ? null : 'Isi per kardus belum ada di 03B.',
})

const options: PoFormOptions = {
  producers: [{ id: 'produsen-1', code: 'CNTG', name: 'Cantiga' }],
  products: [product(MAXOIL, 'MaxOil', '1 L', 15), product(PROBIOMAX, 'Probiomax', '500 ml', 12), product(UNKNOWN_BOX, 'Maxicure', '1000 ml', null)],
  suggestions: {},
}

const subject: RejectSubject = { poId: 'po-1', number: 'PO.0047/CNTG/FLEXO/2026', issue: 1, ean13: MAXOIL, product: 'MaxOil', variant: '1 L', qty: 750 }

const renderReject = (overrides: Partial<RejectSubject> = {}): string =>
  renderToStaticMarkup(createElement(RejectForm, { subject: { ...subject, ...overrides }, options, today: '2026-12-28', onClose: noop, onRejected: noop, onSessionLost: noop }))

const textOf = (html: string): string => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|')

test('Reject PO: nomor tetap, terbitan berikutnya disebut, dan isian sesuai mockup', () => {
  const html = renderReject()
  assert.match(html, /Nomor PO tetap sama\. PO baru ditandai (&quot;|")Terbitan ke-2(&quot;|")\./)
  assert.match(renderReject({ issue: 2 }), /Terbitan ke-3/)
  const text = textOf(html)
  for (const label of ['Alasan reject (wajib)', 'Tanggal terbit baru', 'Deadline baru', 'Produk', 'Qty (pcs)', 'Password']) assert.ok(text.includes(label), label)
  assert.match(html, /placeholder="Botol bocor"/)
  assert.match(html, /type="date"[^>]*value="2026-12-28"/)
})

test('Reject PO: produk dan qty terkunci sampai Ubah ditekan', () => {
  const html = renderReject()
  assert.equal([...html.matchAll(/>Ubah<\/button>/g)].length, 2)
  assert.match(html, /<input[^>]*readOnly=""[^>]*value="MaxOil 1 L"/)
  assert.match(html, /<input[^>]*readOnly=""[^>]*value="750"/)
  assert.doesNotMatch(html, /<select/)
})

test('Reject PO: Batal di kiri, tombol merah penuh di kanan', () => {
  const html = renderReject()
  const text = textOf(html)
  assert.ok(text.indexOf('Batal') < text.indexOf('Reject dan mulai ulang PO'))
  assert.match(html, /<button type="submit" class="is-reject"[^>]*disabled=""[^>]*><svg[^>]*lucide-rotate-ccw/)
})

test('total kardus dihitung ulang dari 03B', () => {
  assert.deepEqual(rejectPreview(options, { ean13: PROBIOMAX, qty: 30 }), { perBox: 12, total: 3 })
  assert.deepEqual(rejectPreview(options, { ean13: MAXOIL, qty: 750 }), { perBox: 15, total: 50 })
  assert.equal(rejectPreview(options, { ean13: UNKNOWN_BOX, qty: 30 }), null)
  assert.equal(rejectPreview(options, { ean13: PROBIOMAX, qty: 0 }), null)
  assert.equal(rejectPreview(options, { ean13: '', qty: 10 }), null)
  assert.match(textOf(renderReject()), /Total kardus\|+50\|/)
})

test('produk dan qty hanya dikirim bila berubah, dan terbitan yang dilihat ikut dikirim', () => {
  const input = { reason: ' Botol bocor ', issued: '2026-12-28', deadline: '2027-01-11', ean13: MAXOIL, qty: 750 }
  assert.deepEqual(rejectBody(subject, input), { issue: 1, reason: 'Botol bocor', issued: '2026-12-28', deadline: '2027-01-11', product: null })
  assert.deepEqual(rejectBody(subject, { ...input, qty: 600 }).product, { ean13: MAXOIL, qty: 600 })
  assert.deepEqual(rejectBody(subject, { ...input, ean13: PROBIOMAX }).product, { ean13: PROBIOMAX, qty: 750 })
})
