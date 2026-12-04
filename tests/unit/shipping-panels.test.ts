import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { cancelDescription, cancelReady } from '@/app/pengiriman/cancel-dialog'
import { CheckSummary } from '@/app/pengiriman/carton-checklist'
import { ContactForm, ContactSummary } from '@/app/pengiriman/contact-panel'
import { HistoryTable } from '@/app/pengiriman/history-panel'
import { freshDetail, readyRowOf, ValidationPanel } from '@/app/pengiriman/validation-panel'
import type { Role } from '@/domain/roles'
import type { ShipmentDetail, ShipmentRow } from '@/domain/shipping/shipment'
import type { SenderView } from '@/server/services/shipping-contact-service'

const noop = () => undefined

const row = (overrides: Partial<ShipmentRow> = {}): ShipmentRow => ({
  id: 'sj-1',
  number: 'SJ/CNTG/12-2026/001',
  producer: { id: 'p-1', code: 'CNTG', name: 'Cantiga' },
  status: 'siap_jalan',
  batch: 'Batch 1 · 17 Nov 2026',
  poNumbers: ['PO.002/CNTG/FLEXO/2026'],
  cartons: { printed: 5, delivered: 0, open: 5 },
  printed: { at: '2026-12-03T03:00:00.000Z', by: 'Admin Uji', note: null },
  delivered: null,
  cancelled: null,
  files: [],
  reprint: null,
  version: 1,
  ...overrides,
})

const history = (rows: ShipmentRow[], admin = true): string =>
  renderToStaticMarkup(createElement(HistoryTable, { rows, admin, busy: false, onValidate: noop, onReprint: noop, onAskReprint: noop, onCancel: noop }))

const file = (id: string, current: boolean) => ({ id, name: `bukti-${id}.pdf`, size: 2048, at: '2026-12-03T05:00:00.000Z', current })

test('ringkasan validasi menyebut jumlah dan kardus yang tidak dicentang', () => {
  const cartons = Array.from({ length: 25 }, (_, at) => ({ id: `k-${at + 1}`, index: at + 1, code: `CNTG-26-0002-${String(at + 1).padStart(3, '0')}`, state: 'dicetak' as const }))
  const detail: ShipmentDetail = { id: 'sj-1', number: 'SJ/CNTG/12-2026/001', batch: null, status: 'siap_jalan', version: 1, files: [], pos: [{ number: 'PO.002/CNTG/FLEXO/2026', product: 'Probiomax', variant: '500 ml', total: 25, cartons }] }
  const checked = new Set(cartons.slice(0, 23).map(carton => carton.id))
  const markup = renderToStaticMarkup(createElement(CheckSummary, { detail, checked }))
  assert.ok(markup.includes('23 dari 25 kardus dicentang.'))
  const missing = (markup.split('class="sj-missing"')[1] ?? '').split('</p>')[0] ?? ''
  assert.ok(missing.includes('Tidak dicentang (2): Kardus 24/25, Kardus 25/25. Kardus ini kembali ke Selesai packing dan bisa masuk surat jalan berikutnya.'))
})

test('Riwayat Terkirim sebagian menampilkan diterima dari dicetak dan file bukti bernomor', () => {
  const delivered = { at: '2026-12-03T05:00:00.000Z', by: 'Admin Uji', note: null }
  const markup = history([row({ status: 'terkirim', cartons: { printed: 5, delivered: 3, open: 0 }, delivered, files: [file('f-1', true), file('f-2', true), file('f-0', false)] })])
  assert.ok(markup.includes('3<small>dari 5</small>'))
  assert.ok(markup.includes('Buka file 1'))
  assert.ok(markup.includes('Buka file 2'))
  assert.ok(markup.includes('href="/api/v1/shipments/sj-1/files/f-1"'))
  assert.ok(markup.includes('target="_blank" rel="noopener"'))
  assert.ok(markup.includes('<details'))
  assert.ok(markup.includes('<summary>Bukti lama (1)</summary>'))
  assert.ok(markup.includes('bukti-f-0.pdf'))
})

test('Riwayat dan pilihan validasi menghitung kardus yang tersisa sesudah batal validasi sebagian', () => {
  const reopened = row({ cartons: { printed: 5, delivered: 0, open: 3 } })
  assert.ok(history([reopened]).includes('3<small>dari 5</small>'))
  assert.ok(history([row()]).includes('<td>5</td>'))
  const panel = renderToStaticMarkup(createElement(ValidationPanel, { role: 'admin', rows: [reopened], lastDelivery: null, selectedId: '', onSelect: noop, onDelivered: noop, onSessionLost: noop, onStale: noop }))
  assert.ok(panel.includes('SJ/CNTG/12-2026/001 · Batch 1 · 17 Nov 2026 · 3 kardus'))
})

test('panel validasi melepas surat jalan yang tidak lagi Siap jalan, misalnya dibatalkan di tab lain', () => {
  const ready = row({ id: 'sj-1', version: 4 })
  const cancelled = row({ id: 'sj-2', number: 'SJ/CNTG/12-2026/002', status: 'batal' })
  assert.equal(readyRowOf([ready, cancelled], 'sj-2'), null)
  assert.equal(readyRowOf([ready], 'sj-hilang'), null)
  assert.equal(readyRowOf([ready, cancelled], 'sj-1'), ready)
  const panel = renderToStaticMarkup(createElement(ValidationPanel, { role: 'admin', rows: [ready, cancelled], lastDelivery: null, selectedId: 'sj-2', onSelect: noop, onDelivered: noop, onSessionLost: noop, onStale: noop }))
  assert.ok(panel.includes('<option value="" selected="">Pilih surat jalan</option>'))
  assert.ok(!panel.includes('Memuat surat jalan'))
})

test('detail validasi dari versi lama tidak dipakai, supaya sesudah konflik versi detail dimuat ulang', () => {
  const ready = row({ id: 'sj-1', version: 4 })
  assert.equal(freshDetail({ detail: { id: 'sj-1', version: 3 } }, ready), null)
  assert.equal(freshDetail({ detail: { id: 'sj-2', version: 4 } }, ready), null)
  assert.equal(freshDetail({ detail: { id: 'sj-1', version: 4 } }, null), null)
  assert.equal(freshDetail({ detail: { id: 'sj-1', version: 4 } }, ready)?.detail.version, 4)
})

test('aksi Riwayat per peran dan status', () => {
  const ready = history([row()])
  for (const text of ['Validasi', 'Ajukan cetak ulang', 'Batalkan surat jalan', 'Siap jalan', 'Dicetak Admin Uji']) assert.ok(ready.includes(text), text)
  assert.ok(history([row({ reprint: { id: 'r-1', status: 'menunggu' } })]).includes('Cetak ulang: menunggu Superadmin'))
  const approved = history([row({ reprint: { id: 'r-1', status: 'disetujui' } })])
  assert.ok(approved.includes('>Cetak ulang</button>'))
  assert.ok(!approved.includes('Ajukan cetak ulang'))
  const cancelled = history([row({ status: 'batal', cancelled: { at: '2026-12-03T06:00:00.000Z', by: 'Admin Uji', reason: 'Salah pilih PO' } })])
  assert.ok(!cancelled.includes('Batalkan surat jalan'))
  assert.ok(cancelled.includes('Dibatalkan'))
  assert.ok(cancelled.includes('Salah pilih PO'))
  const readOnly = history([row()], false)
  for (const text of ['>Validasi<', 'Ajukan cetak ulang', 'Batalkan surat jalan']) assert.ok(!readOnly.includes(text), text)
  assert.ok(history([]).includes('Belum ada surat jalan.'))
})

test('deskripsi dialog Batalkan sesuai status', () => {
  assert.equal(
    cancelDescription(row()),
    'SJ/CNTG/12-2026/001. Kardus di surat jalan ini kembali ke Selesai packing dan bisa masuk surat jalan baru. Nomor surat jalan tetap tersimpan di riwayat.',
  )
  assert.equal(
    cancelDescription(row({ status: 'terkirim' })),
    'SJ/CNTG/12-2026/001. Validasi dibatalkan: kardus yang tercatat Terkirim kembali Siap jalan di surat jalan ini, lalu bisa di-Update ulang atau dibatalkan. File bukti tetap tersimpan.',
  )
})

test('tombol Batalkan baru aktif bila alasan minimal 3 karakter seperti aturan server, dan password terisi', () => {
  assert.equal(cancelReady('ok', 'rahasia'), false)
  assert.equal(cancelReady('  ok  ', 'rahasia'), false)
  assert.equal(cancelReady('rusak', ''), false)
  assert.equal(cancelReady(' rusak ', 'rahasia'), true)
})

test('ringkasan Data surat jalan', () => {
  const summary = (role: Role, sender: SenderView | null, recipient: { name: string; contact: string; address: string; phone: string } | null): string => renderToStaticMarkup(createElement(ContactSummary, { role, sender, recipient }))
  const sender: SenderView = { producer: { id: 'p-1', code: 'CNTG', name: 'Cantiga', labelName: null }, contact: { name: null, address: null, phone: null }, version: 0 }
  const recipient = { name: 'Gudang Uji', contact: 'Petugas Uji', address: 'Jl. Contoh No. 2', phone: '0800-0000-0002' }
  const admin = summary('admin', sender, recipient)
  assert.ok(admin.includes('alamat belum diisi'))
  assert.ok(admin.includes('telp belum diisi'))
  assert.ok(admin.includes('Gudang Uji (Petugas Uji), diatur Superadmin.'))
  assert.ok(summary('superadmin', null, null).includes('Atur penerima'))
  assert.ok(summary('superadmin', null, recipient).includes('Penerima: Gudang Uji (Petugas Uji)'))
})

test('form Data surat jalan memberi pengelola password username tersembunyi, supaya Catatan perubahan tidak terisi username', () => {
  const target = { kind: 'recipient' as const, version: 0, values: { name: '', contact: '', address: '', phone: '' } }
  const markup = renderToStaticMarkup(createElement(ContactForm, { target, username: 'uji.admin', onClose: noop, onSaved: noop, onSessionLost: noop }))
  const tag = /<input [^>]*name="username"[^>]*>/.exec(markup)
  assert.ok(tag)
  for (const part of ['autoComplete="username"', 'value="uji.admin"', 'hidden=""', 'tabindex="-1"']) assert.ok(tag[0].includes(part), part)
  assert.ok(tag.index < markup.indexOf('Catatan perubahan'))
  assert.ok(markup.includes('autoComplete="off"'))
})
