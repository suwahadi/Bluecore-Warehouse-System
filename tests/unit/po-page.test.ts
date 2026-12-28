import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExportOptions } from '@/app/po/export-menu'
import { ImportPicker, importedMessage } from '@/app/po/import-dialog'
import { PoActions } from '@/app/po/po-actions'
import { ReprintBar } from '@/app/po/reprint-bar'
import { RunningList } from '@/app/po/running-dialog'
import { StoredLink } from '@/app/po/stored-link'
import { IssueTag } from '@/components/workspace/issue-tag'
import { reprintSummary, type ReprintStatus, type ReprintView } from '@/domain/po/reprint'
import type { Role } from '@/domain/roles'

const noop = (): void => undefined

const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8')

const range = ([from, to]: [number, number]): number[] => Array.from({ length: to - from + 1 }, (_, offset) => from + offset)

const request = (number: string, cartons: [number, number], status: ReprintStatus = 'menunggu', overrides: Partial<ReprintView> = {}): ReprintView => ({
  id: `${number}-${status}`,
  kind: 'label',
  poId: 'po-1',
  number,
  producer: 'Cantiga',
  label: `Label ${number} · Kardus ${cartons.join('–')}`,
  cartons: range(cartons),
  used: [],
  pending: [],
  reason: 'Printer macet',
  by: 'Admin Cantiga',
  at: '2026-12-28T03:00:00.000Z',
  status,
  decidedBy: null,
  decidedAt: null,
  note: null,
  shipmentId: null,
  version: 1,
  ...overrides,
})

const actions = (superadmin: boolean, producing = 2): string => renderToStaticMarkup(createElement(PoActions, { superadmin, producing, onRunning: noop, onImport: noop, onCreate: noop }))

const buttonsOf = (markup: string): string[] =>
  [...markup.matchAll(/<(button|a)\b[^>]*>(.*?)<\/\1>/g)].map(([, , inner]) =>
    (inner ?? '')
      .replace(/<span class="po-bubble"[^>]*>.*?<\/span>/, '')
      .replace(/<[^>]+>/g, '')
      .trim(),
  )

test('Superadmin melihat empat tombol sesuai urutan, Admin dua', () => {
  assert.deepEqual(buttonsOf(actions(true)), ['Sedang Diproduksi', 'PO Tersimpan', 'Impor Master PO', 'Buat PO'])
  assert.deepEqual(buttonsOf(actions(false)), ['Sedang Diproduksi', 'PO Tersimpan'])
})

test('ikon tombol mengikuti dokumen revisi dan PO Tersimpan menaut ke halamannya', () => {
  const markup = actions(true)
  const icons = [...markup.matchAll(/lucide-([a-z0-9-]+)/g)].map(([, name]) => name)
  assert.deepEqual([...new Set(icons)], ['file-text', 'archive', 'upload', 'file-plus2'])
  assert.match(markup, /<a class="po-action is-small" href="\/po\/tersimpan">/)
})

test('bubble berisi jumlah PO dan hilang bila 0', () => {
  assert.match(actions(true, 2), /<span class="po-bubble">2<\/span>/)
  assert.doesNotMatch(actions(true, 0), /po-bubble/)
})

test('panel samping Sedang Diproduksi dan kolomnya tidak ada lagi', () => {
  for (const file of ['src/app/po/po-view.tsx', 'src/app/po/po.css', 'src/app/admin-dashboard.css']) assert.doesNotMatch(read(file), /po-running|po-layout/, file)
})

const RUNNING = [
  { id: 'a', number: 'PO.0047/CNTG/FLEXO/2026', issue: 1, producer: { name: 'Cantiga' }, product: 'MaxOil', variant: '1 L' },
  { id: 'b', number: 'PO.0052/CNTG/FLEXO/2026', issue: 2, producer: { name: 'Cantiga' }, product: 'Probiomax', variant: '500 ml' },
]

const HINT = 'PO yang label batch-nya sudah dicetak tampil di sini. Cetak label batch bersifat opsional, tergantung vendor.'

const running = (items: typeof RUNNING, superadmin: boolean): string => renderToStaticMarkup(createElement(RunningList, { items, superadmin, onOpen: noop }))

const headingsOf = (markup: string): string[] => [...markup.matchAll(/<th scope="col">(.*?)<\/th>/g)].map(([, text]) => text ?? '')

test('jendela Sedang Diproduksi: teks penjelas, kolom per peran, dan tanda terbitan', () => {
  const markup = running(RUNNING, true)
  assert.ok(markup.includes(HINT))
  assert.deepEqual(headingsOf(markup), ['No. PO', 'Produsen', 'Produk'])
  assert.ok(markup.includes('Probiomax 500 ml'))
  assert.equal(markup.match(/Terbitan ke-2/g)?.length, 1)
  assert.deepEqual(headingsOf(running(RUNNING, false)), ['No. PO', 'Produk'])
})

test('jendela Sedang Diproduksi yang kosong tetap menampilkan teks penjelas', () => {
  const markup = running([], true)
  assert.ok(markup.includes(HINT))
  assert.ok(markup.includes('Belum ada PO.'))
  assert.doesNotMatch(markup, /<table/)
})

test('baris permintaan cetak ulang Superadmin meringkas yang menunggu', () => {
  assert.equal(reprintSummary([], 'superadmin'), null)
  assert.equal(reprintSummary([request('PO.0047', [20, 50], 'disetujui')], 'superadmin'), null)
  assert.deepEqual(reprintSummary([request('PO.0047', [20, 50]), request('PO.0048', [1, 3]), request('PO.0049', [1, 1], 'ditolak')], 'superadmin'), { count: 2, text: 'PO.0047 · Kardus 20–50 · dan 1 lainnya' })
})

test('baris permintaan cetak ulang Admin memuat status pengajuannya', () => {
  assert.equal(reprintSummary([], 'admin'), null)
  assert.deepEqual(reprintSummary([request('PO.0047', [20, 50], 'ditolak')], 'admin'), { count: 1, text: 'PO.0047 · Kardus 20–50 · Ditolak' })
  assert.deepEqual(reprintSummary([request('PO.0047', [20, 50], 'sebagian', { used: range([20, 35]) }), request('PO.0048', [1, 1])], 'admin'), {
    count: 2,
    text: 'PO.0047 · Kardus 20–50 · Sebagian dicetak (16/31) · dan 1 lainnya',
  })
})

test('ringkasan label batch, surat jalan, dan rentang kardus yang panjang', () => {
  assert.equal(reprintSummary([request('PO.0047', [1, 1], 'menunggu', { kind: 'batch', cartons: [] })], 'superadmin')?.text, 'PO.0047 · Label batch')
  assert.equal(reprintSummary([request('PO.0047', [1, 1], 'menunggu', { kind: 'sj', cartons: [], label: 'Surat jalan SJ-001' })], 'superadmin')?.text, 'Surat jalan SJ-001')
  const scattered = Array.from({ length: 30 }, (_, index) => index * 2 + 1)
  assert.equal(reprintSummary([request('PO.0047', [1, 1], 'menunggu', { cartons: scattered })], 'superadmin')?.text, 'PO.0047 · 30 kardus')
})

const bar = (items: ReprintView[], role: Role): string => renderToStaticMarkup(createElement(ReprintBar, { items, role, onOpen: noop, onRefresh: noop, onSessionLost: noop }))

test('baris permintaan cetak ulang berisi jumlah, ringkasan, dan tombol Lihat, hilang bila tidak ada', () => {
  assert.equal(bar([], 'superadmin'), '')
  const markup = bar([request('PO.0047', [20, 50])], 'superadmin')
  assert.match(markup, /Permintaan cetak ulang/)
  assert.match(markup, /<span class="po-bubble">1<\/span>/)
  assert.match(markup, /PO\.0047 · Kardus 20–50/)
  assert.match(markup, /lucide-eye/)
  assert.deepEqual(buttonsOf(markup), ['Lihat'])
})

test('jendela Impor Master PO: area tarik file, tombol Pilih file, dan format', () => {
  const markup = renderToStaticMarkup(createElement(ImportPicker, { busy: false, error: '', onFiles: noop }))
  for (const text of ['Tarik file Master PO ke sini', 'atau', 'Pilih file', '.xlsx, .xlsm, atau .csv. Harga tidak dibaca.', 'accept=".xlsx,.xlsm,.csv"', 'lucide-file-up']) assert.ok(markup.includes(text), text)
  const failed = renderToStaticMarkup(createElement(ImportPicker, { busy: true, error: 'File lebih dari 80 MB.', onFiles: noop }))
  assert.match(failed, /role="alert"[^>]*>File lebih dari 80 MB\./)
  assert.match(failed, /Membaca file…/)
})

test('pesan setelah impor menyebut jumlah PO yang ditambahkan', () => {
  assert.equal(importedMessage({ added: 3, changed: 0 }), '3 PO ditambahkan')
  assert.equal(importedMessage({ added: 3, changed: 2 }), '3 PO ditambahkan, 2 PO diganti')
  assert.equal(importedMessage({ added: 0, changed: 2 }), '0 PO ditambahkan, 2 PO diganti')
})

test('menu ekspor: sesuai tampilan dan semua, dengan jumlah PO', () => {
  const markup = renderToStaticMarkup(createElement(ExportOptions, { shown: 12, total: 1181, busy: false, onExport: noop }))
  assert.deepEqual(buttonsOf(markup), ['Sesuai tampilan (12 PO)', 'Ekspor semua (1.181 PO)'])
  assert.ok(markup.includes('Berkas .xlsx, tanpa harga. Bisa diimpor balik lewat Impor Master PO.'))
  assert.match(renderToStaticMarkup(createElement(ExportOptions, { shown: 0, total: 5, busy: false, onExport: noop })), /<button[^>]*disabled=""[^>]*>Sesuai tampilan \(0 PO\)/)
})

const stored = (query: string): string => renderToStaticMarkup(createElement(StoredLink, { texts: ['PO.0047/CNTG/FLEXO/2026 MaxOil 1 L Cantiga', 'PO.0052/CNTG/FLEXO/2026 Probiomax 500 ml Cantiga'], query }))

test('pencarian menaut ke PO Tersimpan dengan kata kunci yang sama', () => {
  assert.match(stored('maxoil 1 l'), /<a [^>]*href="\/po\/tersimpan\?cari=maxoil%201%20l"[^>]*>1 PO ditemukan di PO Tersimpan<\/a>/)
  assert.match(stored('FLEXO'), /2 PO ditemukan di PO Tersimpan/)
  assert.equal(stored('tidak ada'), '')
})

test('tanda terbitan hanya untuk terbitan ke-2 dan seterusnya', () => {
  const tag = (issue: number): string => renderToStaticMarkup(createElement(IssueTag, { issue }))
  assert.equal(tag(1), '')
  assert.match(tag(2), />Terbitan ke-2</)
})

test('setiap layar yang menampilkan PO aktif memasang tanda terbitan', () => {
  for (const file of ['src/app/po/po-columns.tsx', 'src/app/po/po-detail-dialog.tsx', 'src/app/pengiriman/print-panel.tsx', 'src/app/packing/station.tsx', 'src/app/packing/po-cartons-panel.tsx']) assert.match(read(file), /<IssueTag issue=/, file)
})

test('tanda terbitan tidak masuk stiker, label batch, surat jalan, dan PDF', () => {
  for (const file of ['src/app/po/stickers.tsx', 'src/app/po/batch-print.tsx', 'src/app/pengiriman/sheet-print.tsx']) assert.doesNotMatch(read(file), /IssueTag|issueText/, file)
})
