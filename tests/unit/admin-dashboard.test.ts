import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DashboardTiles, DeadlinePanel, PackingNotes, ProducingPanel, ShipLinks } from '@/app/admin-dashboard-parts'
import { WORK_FLOW_STEPS, WorkFlow } from '@/app/work-flow'
import type { DashboardData, DeadlineRow, ProducingRow } from '@/domain/po/overview'

const noop = (): void => undefined

const DATA: DashboardData = { total: 12, lateCount: 2, dueToday: 1, printedToday: 4, printedEver: 3, producing: 5, fresh: 6, deadlineRows: [], producingRows: [], notes: [] }

const LATE_ROW: DeadlineRow = { id: 'po-1', number: 'PO.001/CNTG/FLEXO/2026', issue: 2, deadline: '2026-11-20', product: 'Probiomax', variant: '500 ml', status: 'Terlambat', late: true, reprintOk: true }

const PRODUCING_ROW: ProducingRow = { id: 'po-3', number: 'PO.003/CNTG/FLEXO/2026', issue: 2, product: 'Maxicure', variant: '500 ml', batchOn: '2026-11-18', batchBy: 'Admin Uji', reprintOk: false }

const render = (element: Parameters<typeof renderToStaticMarkup>[0]): string => renderToStaticMarkup(element)

test('lima tile dengan angka dan keterangan prototipe', () => {
  const markup = render(createElement(DashboardTiles, { data: DATA, onDeadline: noop, onProducing: noop }))
  for (const text of [
    'Lewat Deadline',
    'PO lewat deadline, belum Terkirim',
    'Deadline Hari Ini',
    'PO jatuh tempo hari ini',
    'PO Tercetak Hari Ini',
    '3 / 12 PO sudah tercetak',
    'Sedang Diproduksi',
    'label batch sudah dicetak, label kardus belum',
    'PO Baru',
    'dari 12 PO masuk',
    'aria-label="Lihat tabel Deadline Terdekat"',
    'aria-label="Lihat tabel Sedang Diproduksi"',
    'aria-label="Buka daftar PO"',
    'href="/po"',
  ])
    assert.ok(markup.includes(text), text)
})

test('cincin PO tercetak memakai SVG 84 dan label aria prototipe', () => {
  const markup = render(createElement(DashboardTiles, { data: DATA, onDeadline: noop, onProducing: noop }))
  assert.ok(markup.includes('viewBox="0 0 84 84"'))
  assert.ok(markup.includes('aria-label="PO yang label kardusnya sudah dicetak: 3 dari 12"'))
  assert.ok(markup.includes('>25%</text>'))
  assert.ok(!markup.includes('style='))
})

test('Validasi Kirim menaut ke Pengiriman, Retur nonaktif', () => {
  const markup = render(createElement(ShipLinks))
  for (const text of ['href="/pengiriman"', 'Validasi Kirim', 'Cetak surat jalan per batch, lalu upload surat jalan bertanda tangan', 'disabled=""', 'title="Retur: belum tersedia"', 'Barang kembali dari Flexofast', 'Belum tersedia'])
    assert.ok(markup.includes(text), text)
})

test('Deadline Terdekat: nomor PO dipatah di garis miring, tag Pengajuan diterima, sel terlambat merah', () => {
  const markup = render(createElement(DeadlinePanel, { rows: [LATE_ROW], flash: false, onOpen: noop }))
  for (const text of ['PO.001/<wbr/>CNTG/', 'Pengajuan diterima', 'is-late-cell', 'is-late', 'is-reprint-ok', '20 Nov 2026', 'tone-attention', 'Deadline Terdekat', 'Semua PO'])
    assert.ok(markup.includes(text), text)
  assert.ok(!markup.includes('is-flash'))
  assert.ok(render(createElement(DeadlinePanel, { rows: [LATE_ROW], flash: true, onOpen: noop })).includes('is-flash'))
})

test('tabel kosong memakai teks prototipe', () => {
  assert.ok(render(createElement(DeadlinePanel, { rows: [], flash: false, onOpen: noop })).includes('Tidak ada PO yang belum Terkirim.'))
  assert.ok(render(createElement(ProducingPanel, { count: 0, rows: [], onOpen: noop })).includes('Belum ada PO yang sedang diproduksi. PO menjadi Sedang diproduksi saat label batch dicetak.'))
})

test('Sedang Diproduksi: tanggal, pencetak, dan tombol Buka', () => {
  const markup = render(createElement(ProducingPanel, { count: 1, rows: [PRODUCING_ROW], onOpen: noop }))
  for (const text of ['18 Nov 2026', 'Admin Uji', 'aria-label="Buka PO.003/CNTG/FLEXO/2026"', 'Label batch dicetak', 'class="ob-new-count">1<'])
    assert.ok(markup.includes(text), text)
})

test('catatan packing diakhiri titik', () => {
  const markup = render(createElement(PackingNotes, { notes: [{ id: 'po-1', number: 'PO.001/CNTG/FLEXO/2026', issue: 2, text: 'Hold barang 2 pcs BN X: penyok. Dilaporkan Staf' }], onOpen: noop }))
  assert.ok(markup.includes('aria-label="Selisih PO.001/CNTG/FLEXO/2026"'))
  assert.ok(markup.includes(' Hold barang 2 pcs BN X: penyok. Dilaporkan Staf.</p>'))
})

test('tabel dan catatan Dashboard menandai terbitan ke-2', () => {
  const notes = [{ id: 'po-1', number: 'PO.001/CNTG/FLEXO/2026', issue: 2, text: 'Kardus 1: berat menyimpang' }]
  for (const element of [createElement(DeadlinePanel, { rows: [LATE_ROW], flash: false, onOpen: noop }), createElement(ProducingPanel, { count: 1, rows: [PRODUCING_ROW], onOpen: noop }), createElement(PackingNotes, { notes, onOpen: noop })])
    assert.ok(render(element).includes('Terbitan ke-2'))
})

test('Alur kerja lima langkah verbatim', () => {
  assert.deepEqual(WORK_FLOW_STEPS, [
    { who: 'Superadmin', title: 'PO masuk', detail: 'Bluecore membuat atau mengimpor PO.', status: 'Baru' },
    { who: 'Admin', title: 'Tanggal produksi dan label (BN/ED)', detail: 'Isi tanggal produksi (BN dan ED otomatis), cetak 1 label per kardus.', status: 'Siap picking' },
    { who: 'Staf', title: 'Packing', detail: 'Aktifkan kamera, scan nomor PO, scan tiap pcs, timbang, tutup, scan label lagi. Direkam kamera. Hold barang dilaporkan ke Admin.', status: 'Packing' },
    { who: 'Admin', title: 'Siap kirim → Siap jalan', detail: 'Kardus selesai dipacking langsung siap kirim. Di Pengiriman, pilih tanggal terbit PO (batch), pilih PO, lalu cetak surat jalan. Status jadi Siap jalan.', status: 'Siap jalan' },
    { who: 'Admin', title: 'Terkirim', detail: 'Upload surat jalan bertanda tangan penerima, lalu Update. Status jadi Terkirim.', status: 'Selesai' },
  ])
  const markup = render(createElement(WorkFlow))
  for (const text of ['Alur kerja', 'tone-done">Siap jalan<', 'tone-done">Selesai<', 'tone-ready">Baru<', 'is-superadmin', 'is-admin', 'is-staf']) assert.ok(markup.includes(text), text)
})

test('beranda Admin memakai Dashboard, Staf tidak berubah', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf8')
  for (const text of ['adminDashboard(', 'description="PO dan kardus."', '<AdminDashboard', '<StaffHome']) assert.ok(page.includes(text), text)
})

test('Dashboard terbaca di tema Gelap dan Kontras: tile, panel Deadline, baris terlambat, dan lencana status', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/app/admin-dashboard.css'), 'utf8')
  const themed = ':is([data-theme=dark],[data-theme=contrast])'
  for (const selector of [
    `${themed} .ob-r27 .ob-tile:not(.is-red):not(.is-yellow){`,
    `${themed} .ob-r27 .ob-tile.is-red{`,
    `${themed} .ob-r27 .ob-tile.is-red :is(h2,strong,p){`,
    `${themed} .ob-r27 .ob-tile.is-yellow{`,
    `${themed} .ob-r27 .ob-tile.is-yellow :is(h2,strong,p){`,
    `${themed} .ob-ring-fill{`,
    `${themed} .ob-r27 .ob-tile .ob-tile-arrow{`,
    `${themed} .sop-panel.ob-panel.ob-deadline.is-red{`,
    `${themed} .ob-deadline tr.is-late :is(th,td small){`,
    `${themed} .ob-r27-soon>:is(a,button){`,
    `${themed} .ob-soon button{`,
    `${themed} .ob-diff-banner{`,
  ])
    assert.ok(css.includes(selector), selector)
  assert.match(readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf8'), /import '@\/components\/workspace\/data-sheet\.css'/)
})

test('judul tile minimal 14 px dan boleh turun baris di layar sempit', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/app/admin-dashboard.css'), 'utf8')
  assert.ok(css.includes('.ob-r27 .ob-tile h2{font-size:clamp(14px,.9vw,16px)}'))
  assert.ok(!css.includes('clamp(13px'))
  assert.ok(!css.includes('.ob-r27 .ob-tile-ring h2{white-space:nowrap}'))
  assert.ok(!css.includes('.ob-r27 .ob-tile h2{white-space:nowrap'))
})

test('panah tile biru seperti prototipe, panah tile merah tetap terbaca saat hover di semua tema', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/app/admin-dashboard.css'), 'utf8')
  const themed = ':is([data-theme=dark],[data-theme=contrast])'
  for (const rule of [
    '.ob-tile-go:not(.is-attention) .ob-tile-arrow{color:#024c90}',
    '.ob-tile-go:not(.is-attention) .ob-tile-arrow:hover{background:#024c90}',
    '.ob-r27 .ob-tile.is-red .ob-tile-arrow:hover{color:#fff;background:#a52236}',
    `${themed} .ob-r27 .ob-tile .ob-tile-arrow{color:#8fc3f3;background:transparent}`,
    `${themed} .ob-r27 .ob-tile.is-red .ob-tile-arrow{color:#ffc4ce}`,
    `${themed} .ob-r27 .ob-tile .ob-tile-arrow:hover{color:#fff;background:#024c90;border-color:#024c90}`,
    `${themed} .ob-r27 .ob-tile.is-red .ob-tile-arrow:hover{background:#a52236;border-color:#a52236}`,
  ])
    assert.ok(css.includes(rule), rule)
})
