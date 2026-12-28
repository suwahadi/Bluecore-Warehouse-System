import '../support/stylesheets'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DeletedChoice } from '@/app/data/merge-review'
import { StoredDetailBody } from '@/app/po/tersimpan/stored-detail-dialog'
import { filterStored, StoredTable } from '@/app/po/tersimpan/stored-view'
import { SystemNotes } from '@/app/system-notes'
import type { Role } from '@/domain/roles'
import type { CartonRow } from '@/server/services/job-records'
import type { StoredPo, StoredPoDetail } from '@/server/services/stored-po-service'

const noop = () => undefined

const finished = (overrides: Partial<StoredPo> = {}): StoredPo => ({
  id: 'po-1',
  kind: 'selesai',
  poId: 'po-1',
  number: 'PO.0047/CNTG/FLEXO/2026',
  issue: 1,
  producer: { id: 'produsen-1', name: 'Cantiga' },
  product: 'MaxOil',
  variant: '1 L',
  qty: 750,
  total: 50,
  issued: '2026-11-17',
  deadline: '2026-12-20',
  closedAt: '2026-12-18T03:00:00.000Z',
  shipments: ['SJ/CNTG/12-2026/001', 'SJ/CNTG/12-2026/002'],
  ...overrides,
})

const rejected = (overrides: Partial<StoredPo> = {}): StoredPo => finished({ id: 'tutup-1', kind: 'reject', poId: null, number: 'PO.0052/CNTG/FLEXO/2026', closedAt: '2026-12-19T03:00:00.000Z', shipments: [], ...overrides })

type TableCase = { role?: Role; rows?: StoredPo[]; query?: string }

const render = ({ role = 'superadmin', rows = [finished()], query = '' }: TableCase): string =>
  renderToStaticMarkup(createElement(StoredTable, { rows, role, userId: 'akun-1', producers: [{ id: 'produsen-1', name: 'Cantiga' }], initialQuery: query, onOpen: noop }))

const plain = (html: string): string => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|')

const headingsOf = (html: string): string[] => [...html.matchAll(/<th\b[^>]*scope="col"[^>]*>(.*?)<\/th>/gs)].map(([, inner]) => plain(inner ?? '').replaceAll('|', ''))

const carton: CartonRow = {
  id: 'kardus-1',
  index: 1,
  code: 'CNTG-26-0047-001',
  barcode: '12600470010001',
  qty: 15,
  bn: 'MO/2/281226-01',
  print: { by: 'Admin Cantiga', count: 1, reason: null, at: '2026-12-18T03:00:00.000Z' },
  status: 'Terkirim',
  shipment: 'SJ/CNTG/12-2026/001',
  packing: { by: 'Staf Satu', done: true, weightGrams: 12550, at: '2026-12-18T03:00:00.000Z', weightCheck: null, labelGrams: null, diffGrams: null, confirmedAt: null },
  cancellations: [],
}

const detailOf = (row: StoredPo, overrides: Partial<StoredPoDetail> = {}): StoredPoDetail => ({
  ...row,
  perBox: 15,
  box: 'Kardus L',
  ean13: '8991001000013',
  lots: [{ bn: 'MO/2/281226-01', ed: '2028-12-28', producedOn: '2026-12-28', seq: 1, from: 1, to: 50 }] as StoredPoDetail['lots'],
  cartons: [carton],
  rejected: null,
  ...overrides,
})

const renderDetail = (detail: StoredPoDetail, superadmin = true): string => renderToStaticMarkup(createElement(StoredDetailBody, { detail, onReject: superadmin ? noop : undefined }))

test('kolom PO Tersimpan sesuai dokumen, Produsen hanya untuk Superadmin', () => {
  assert.deepEqual(headingsOf(render({ role: 'superadmin' })), ['Status', 'No. PO', 'Produsen', 'Produk', 'Varian', 'Qty', 'Total kardus', 'Tanggal terbit', 'Deadline', 'Tanggal selesai atau reject', 'Nomor surat jalan'])
  assert.equal(headingsOf(render({ role: 'admin' })).includes('Produsen'), false)
})

test('status Selesai, Reject dengan terbitannya, dan teks saat kosong', () => {
  assert.match(plain(render({})), /\|Selesai\|/)
  assert.match(render({ rows: [rejected({ issue: 1 })] }), /Reject · Terbitan ke-1/)
  assert.match(render({ rows: [finished({ issue: 2 })] }), /class="issue-tag"[^>]*>Terbitan ke-2</)
  assert.match(render({ rows: [] }), /Belum ada PO yang selesai\./)
  assert.match(render({}), /SJ\/CNTG\/12-2026\/001, SJ\/CNTG\/12-2026\/002/)
})

test('filter Semua, Selesai, dan Reject dengan jumlahnya', () => {
  const html = render({ rows: [finished(), rejected(), rejected({ id: 'tutup-2', issue: 2 })] })
  const tabs = [...html.matchAll(/<button type="button"[^>]*aria-pressed="(true|false)"[^>]*>(.*?)<\/button>/gs)].map(([, on, inner]) => [plain(inner ?? '').replaceAll('|', ' ').trim(), on])
  assert.deepEqual(tabs, [['Semua 3', 'true'], ['Selesai 1', 'false'], ['Reject 2', 'false']])
  const rows = [finished(), rejected()]
  assert.deepEqual(filterStored(rows, { kind: 'semua', producerId: '' }).length, 2)
  assert.deepEqual(filterStored(rows, { kind: 'reject', producerId: '' }).map(row => row.id), ['tutup-1'])
  assert.deepEqual(filterStored(rows, { kind: 'semua', producerId: 'lain' }), [])
})

test('yang terbaru selesai atau di-reject di atas, dan kata kunci dari halaman PO langsung dipakai', () => {
  const html = render({ rows: [finished(), rejected()] })
  assert.ok(html.indexOf('PO.0052') < html.indexOf('PO.0047'))
  const found = render({ rows: [finished(), rejected()], query: 'PO.0047' })
  assert.match(found, /value="PO\.0047"/)
  assert.ok(!found.includes('PO.0052'))
})

test('detail hanya baca: BN dan ED, kardus, surat jalan, video, tanpa tombol ubah', () => {
  const html = renderDetail(detailOf(finished()))
  for (const text of ['MO/2/281226-01', 'Kardus 1/1', 'SJ/CNTG/12-2026/002', 'href="/videos?resi=CNTG-26-0047-001"']) assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, /Batalkan packing|Ajukan cetak ulang|Ubah PO|Hapus PO/)
  assert.match(html, /Reject PO/)
  assert.doesNotMatch(renderDetail(detailOf(finished()), false), /Reject PO/)
})

test('detail terbitan yang di-reject menyebut alasan, nama, waktu, produk dan qty lama, tanpa Reject PO', () => {
  const html = renderDetail(detailOf(rejected(), { rejected: { reason: 'Botol bocor', by: 'Superadmin', at: '2026-12-19T03:00:00.000Z' } }))
  for (const text of ['Botol bocor', 'Superadmin', 'MaxOil 1 L', '750 pcs']) assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, />Reject PO</)
  const untouched = renderDetail(detailOf(rejected(), { rejected: { reason: 'Salah qty', by: 'Superadmin', at: '2026-12-19T03:00:00.000Z' }, lots: [], cartons: [] }))
  assert.match(untouched, /PO ini di-reject sebelum diproses\./)
})

test('Catatan sistem tampil bila ada isinya', () => {
  const html = renderToStaticMarkup(createElement(SystemNotes, { notes: [{ at: '2026-12-28T03:00:00.000Z', number: 'PO.0047/CNTG/FLEXO/2026', producer: 'Cantiga', text: 'Barcode kardus memakai urutan batch 02 karena 01 pernah dipakai. BN yang tercetak tidak berubah.' }] }))
  for (const text of ['Catatan sistem', 'PO.0047/CNTG/FLEXO/2026', 'Cantiga', 'urutan batch 02 karena 01']) assert.ok(html.includes(text), text)
  assert.equal(renderToStaticMarkup(createElement(SystemNotes, { notes: [] })), '')
})

test('pilihan menambahkan PO yang pernah dihapus awalnya tidak dicentang', () => {
  const html = renderToStaticMarkup(createElement(DeletedChoice, { numbers: ['PO.0047/CNTG/FLEXO/2026'], checked: false, busy: false, onChange: noop }))
  assert.match(html, /1 PO pernah dihapus, tambahkan lagi\?/)
  assert.doesNotMatch(html, /checked=""/)
})
