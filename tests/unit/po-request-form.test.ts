import '../support/stylesheets'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartonTable, RequestForm } from '@/app/po/carton-table'
import { PoDeleteForm } from '@/app/po/po-delete-dialog'
import { ReprintFields, reprintBody } from '@/app/po/reprint-form'
import { ReprintProgress } from '@/app/po/reprint-progress'
import { ReprintRequestList } from '@/app/po/reprint-requests'
import { openBatchRequest, type ReprintStatus, type ReprintView } from '@/domain/po/reprint'
import type { CartonRow } from '@/server/services/job-records'
import type { PoDetail } from '@/server/services/po-service'

const noop = () => undefined

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, offset) => from + offset)

const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8')

const textOf = (html: string): string => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, '|')

const submitButton = (html: string): string => html.match(/<button type="submit"[^>]*>.*?<\/button>/s)?.[0] ?? ''

type FormCase = { total?: number; printed: number[]; shipped?: number[]; all?: boolean; from: number; to: number; reason?: string; busy?: boolean; error?: string }

const renderForm = ({ total = 60, printed, shipped = [], all = false, from, to, reason = 'Printer macet', busy = false, error = '' }: FormCase): string =>
  renderToStaticMarkup(
    createElement(ReprintFields, {
      cartons: range(1, total).map(index => ({ index, printed: printed.includes(index), shipped: shipped.includes(index) })),
      choice: { all, from, to, reason },
      busy,
      error,
      onChange: noop,
      onClose: noop,
      onSubmit: noop,
    }),
  )

const renderProgress = ({ left, pending }: { left: number[]; pending: number[] }): string => renderToStaticMarkup(createElement(ReprintProgress, { left, pending, busy: false, onPrint: noop, onConfirm: noop }))

const detailOf = (overrides: Partial<PoDetail>): PoDetail =>
  ({ id: 'po-1', number: 'PO.0047/CNTG/FLEXO/2026', issue: 1, product: 'MaxOil', variant: '1 L', qty: 750, origin: 'manual', lockState: 'none', ...overrides }) as PoDetail

const renderDelete = (overrides: Partial<PoDetail>): string => renderToStaticMarkup(createElement(PoDeleteForm, { detail: detailOf(overrides), onClose: noop, onDeleted: noop, onSessionLost: noop }))

const request = (status: ReprintStatus, overrides: Partial<ReprintView> = {}): ReprintView => ({
  id: `minta-${status}`,
  kind: 'label',
  poId: 'po-1',
  number: 'PO.0047/CNTG/FLEXO/2026',
  producer: 'Cantiga',
  label: 'Label PO.0047/CNTG/FLEXO/2026 · Kardus 20–50',
  cartons: range(20, 50),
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

test('form pengajuan surat jalan mengunci tombol kirim selama permintaan berjalan, supaya tidak terkirim dua kali', () => {
  const html = renderToStaticMarkup(createElement(RequestForm, { label: 'Ajukan cetak ulang surat jalan SJ/CNTG/12-2026/001', busy: true, onCancel: noop, onSubmit: noop }))
  assert.match(submitButton(html), /disabled=""/)
  assert.match(submitButton(html), />Mengirim…</)
})

test('form pengajuan surat jalan yang tidak sibuk menampilkan tombol Ajukan ke Superadmin', () => {
  const html = renderToStaticMarkup(createElement(RequestForm, { label: 'Ajukan cetak ulang surat jalan SJ/CNTG/12-2026/001', busy: false, onCancel: noop, onSubmit: noop }))
  assert.match(submitButton(html), />Ajukan ke Superadmin</)
})

test('Ajukan cetak ulang menyebut jumlah kardus dan yang dilewati', () => {
  const html = renderForm({ printed: range(1, 60), shipped: [21], from: 20, to: 50 })
  assert.match(html, /Ajukan 30 kardus ke Superadmin/)
  assert.match(html, /Kardus 21 sudah Terkirim dan tidak ikut diajukan\./)
  assert.match(html, /Semua label \(59 kardus\)/)
  const unprinted = renderForm({ printed: range(1, 40), from: 20, to: 50 })
  assert.match(unprinted, /Ajukan 21 kardus ke Superadmin/)
  assert.match(unprinted, /Kardus 41–50 belum pernah dicetak dan tidak ikut diajukan\./)
  assert.doesNotMatch(renderForm({ printed: range(1, 60), from: 20, to: 50 }), /tidak ikut diajukan/)
})

test('Ajukan cetak ulang mengikuti mockup: pilihan, alasan wajib, Tutup di kiri', () => {
  const html = renderForm({ printed: range(1, 60), from: 20, to: 50 })
  const text = textOf(html)
  assert.ok(text.includes('Ajukan cetak ulang'))
  assert.ok(text.includes('Dari kardus') && text.includes('hingga'))
  assert.ok(text.includes('Alasan (wajib)'))
  assert.match(html, /placeholder="Printer macet di kardus 20"/)
  assert.match(html, /<button type="button"[^>]*><svg[^>]*lucide-x\b.*?<\/svg>Tutup<\/button>/s)
  assert.match(submitButton(html), /lucide-send/)
  assert.ok(text.indexOf('Tutup') < text.indexOf('Ajukan 31 kardus ke Superadmin'))
})

test('Ajukan cetak ulang terkunci tanpa alasan, tanpa kardus, atau selama mengirim', () => {
  const locked = (choice: Partial<FormCase>): boolean => /disabled=""/.test(submitButton(renderForm({ printed: range(1, 60), from: 20, to: 50, ...choice })))
  assert.equal(locked({}), false)
  assert.equal(locked({ reason: ' ab ' }), true)
  assert.equal(locked({ from: 50, to: 20 }), true)
  assert.equal(locked({ busy: true }), true)
  assert.match(renderForm({ printed: range(1, 60), from: 1, to: 2, error: 'Kardus 2 masih ada di pengajuan lain.' }), /role="alert"[^>]*>Kardus 2 masih ada di pengajuan lain\./)
})

test('Semua label mengajukan seluruh kardus PO, rentang mengajukan pilihannya, keduanya menyebut terbitan', () => {
  assert.deepEqual(reprintBody({ all: true, from: 20, to: 50, reason: ' Label pudar ' }, 60, 2), { kind: 'label', from: 1, to: 60, reason: 'Label pudar', issue: 2 })
  assert.deepEqual(reprintBody({ all: false, from: 20, to: 50, reason: 'Printer macet' }, 60, 1), { kind: 'label', from: 20, to: 50, reason: 'Printer macet', issue: 1 })
})

test('Cetak sekarang menyebut sisa, dan pertanyaan muncul selama ada potongan yang belum dijawab', () => {
  const ready = renderProgress({ left: range(20, 50), pending: [] })
  assert.match(ready, /Cetak sekarang \(31\)/)
  assert.doesNotMatch(ready, /Tercetak sampai kardus berapa/)
  const asking = renderProgress({ left: [], pending: range(20, 50) })
  assert.match(asking, /Tercetak sampai kardus berapa\?/)
  assert.match(asking, /value="50"/)
  assert.match(asking, /Belum ada yang tercetak/)
  assert.doesNotMatch(asking, /Cetak sekarang/)
  assert.equal(renderProgress({ left: [], pending: [] }), '')
})

test('Cetak sekarang memberi tahu bila dicetak bertahap 50 label', () => {
  assert.match(renderProgress({ left: range(1, 120), pending: [] }), /Cetak sekarang \(120\).*Dikirim 50 label per dialog cetak\./s)
  assert.doesNotMatch(renderProgress({ left: range(1, 50), pending: [] }), /per dialog cetak/)
})

test('tombol cetak di daftar permintaan ditentukan pemanggilnya', () => {
  const render = (action?: (item: ReprintView) => string) =>
    renderToStaticMarkup(createElement(ReprintRequestList, { items: [request('sebagian', { used: range(20, 35) }), request('menunggu')], superadmin: false, action, onDecided: noop, onSessionLost: noop }))
  assert.match(render(item => (item.status === 'sebagian' ? 'TOMBOL' : '')), /Sebagian dicetak \(16\/31\).*TOMBOL/s)
  assert.match(render(), /is-reprint-ok/)
})

test('pengajuan label batch yang batal tidak menghalangi pengajuan baru', () => {
  const batch = (status: ReprintStatus) => request(status, { kind: 'batch', cartons: [] })
  assert.equal(openBatchRequest([batch('batal'), batch('dipakai'), batch('ditolak'), request('menunggu')]), undefined)
  assert.equal(openBatchRequest([batch('batal'), batch('menunggu')])?.status, 'menunggu')
  assert.equal(openBatchRequest([batch('disetujui')])?.status, 'disetujui')
})

test('Hapus PO: konfirmasi sederhana sebelum diproses, alasan dan password sesudahnya', () => {
  const simple = renderDelete({ lockState: 'none', issue: 1 })
  assert.doesNotMatch(simple, /type="password"/)
  assert.match(simple, /Hapus PO\.0047\/CNTG\/FLEXO\/2026\?/)
  assert.ok(textOf(simple).indexOf('Batal') < textOf(simple).lastIndexOf('Hapus PO'))
  assert.match(renderDelete({ lockState: 'prepared', issue: 1 }), /type="password"/)
  assert.match(renderDelete({ lockState: 'printed', issue: 1 }), /type="password"/)
  assert.match(renderDelete({ lockState: 'none', issue: 2 }), /type="password"/)
})

test('Hapus PO yang sudah dicetak tidak lagi diblokir dan menjelaskan akibatnya', () => {
  const html = renderDelete({ lockState: 'printed', issue: 2, origin: 'file' })
  assert.doesNotMatch(html, /PO tidak bisa dihapus/)
  assert.match(html, /Label yang sudah dicetak tidak berlaku lagi/)
  assert.match(html, /Terbitan lama yang sudah di-reject tetap ada di PO Tersimpan/)
  assert.match(html, /Impor berikutnya menanyakan dulu sebelum menambahkannya lagi/)
})

const carton: CartonRow = {
  id: 'kardus-1',
  index: 1,
  code: 'CNTG-26-0047-001',
  barcode: '12600470010001',
  qty: 15,
  bn: 'MO/2/281226-01',
  print: { by: 'Admin Cantiga', count: 1, reason: null, at: '2026-12-28T03:00:00.000Z' },
  status: 'Selesai packing',
  shipment: null,
  packing: null,
  cancellations: [],
}

test('tabel kardus tanpa formulir cetak ulang per baris, dan tanpa kolom Aksi dalam mode baca', () => {
  const render = (onUnpack?: () => void) => renderToStaticMarkup(createElement(CartonTable, { cartons: [carton], perBox: 15, busy: false, onUnpack }))
  assert.match(render(noop), />Aksi<.*Batalkan packing/s)
  assert.doesNotMatch(render(noop), /cetak ulang/i)
  assert.doesNotMatch(render(), />Aksi<|<button/)
})

test('setiap perubahan dari Detail PO mengirim terbitan yang sedang dilihat', () => {
  const sends = (file: string): string[] => read(file).split('\n').filter(line => /apiSend\(`\/api\/v1\/purchase-orders\/\$\{(detail\.)?id\}\/|await sendPrint\(|apiSend\(path, 'DELETE'|path, \{.*'DELETE'\)|purchase-orders\/\$\{edit\.id\}/.test(line))
  for (const file of ['src/app/po/lots-form.tsx', 'src/app/po/batch-label-panel.tsx', 'src/app/po/po-detail-dialog.tsx', 'src/app/po/po-delete-dialog.tsx', 'src/app/po/po-form-dialog.tsx']) {
    assert.ok(sends(file).length > 0, file)
    for (const line of sends(file)) assert.match(line, /issue/, `${file}: ${line.trim()}`)
  }
})
