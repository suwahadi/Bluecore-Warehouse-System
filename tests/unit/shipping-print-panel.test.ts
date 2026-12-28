import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PrintPanel, printRoundKey } from '@/app/pengiriman/print-panel'
import type { Role } from '@/domain/roles'
import type { ShipmentRow } from '@/domain/shipping/shipment'
import type { ReadyView } from '@/server/services/shipment-service'

const READY: ReadyView = {
  count: 2,
  batches: [
    {
      key: '2026-11-17',
      label: 'Batch 1 · 17 Nov 2026',
      pos: [
        { id: 'po-1', number: 'PO.001/CNTG/FLEXO/2026', issue: 1, product: 'Probiomax', variant: '500 ml', cartons: 2 },
        { id: 'po-2', number: 'PO.002/CNTG/FLEXO/2026', issue: 2, product: 'Maxicure', variant: '500 ml', cartons: 5 },
      ],
    },
  ],
}

const render = (overrides: Partial<{ role: Role; ready: ReadyView; senderReady: boolean; recipientReady: boolean }> = {}): string =>
  renderToStaticMarkup(createElement(PrintPanel, { role: 'admin', ready: READY, senderReady: true, recipientReady: true, busy: false, onPrint: () => undefined, ...overrides }))

test('Superadmin hanya melihat', () => {
  const markup = render({ role: 'superadmin' })
  assert.ok(markup.includes('Lihat saja. Cetak surat jalan dilakukan Admin produsen.'))
  assert.ok(markup.includes('2 PO siap'))
  assert.ok(!markup.includes('<select'))
})

test('data pengirim belum lengkap menautkan ke form data pengirim', () => {
  const markup = render({ senderReady: false })
  assert.ok(markup.includes('Lengkapi alamat produsen dulu: alamat dan telp pengirim belum diisi.'))
  assert.ok(markup.includes('href="#data-pengirim"'))
  assert.ok(markup.includes('Isi data pengirim'))
})

test('data penerima belum diatur', () => {
  assert.ok(render({ recipientReady: false }).includes('Data penerima surat jalan belum diatur Superadmin.'))
})

test('tidak ada PO siap', () => {
  const markup = render({ ready: { count: 0, batches: [] } })
  assert.ok(markup.includes('Belum ada kardus selesai packing yang belum masuk surat jalan.'))
  assert.ok(markup.includes('0 PO siap'))
})

test('keadaan siap menampilkan pilihan batch', () => {
  const markup = render()
  assert.ok(markup.includes('1. Pilih tanggal terbit PO (batch)'))
  assert.ok(markup.includes('>Pilih tanggal</option>'))
  assert.ok(markup.includes('>Batch 1 · 17 Nov 2026 · 2 PO</option>'))
  assert.ok(markup.includes('Cetak surat jalan'))
})

const shipmentRow = (id: string, printedAt: string, overrides: Partial<ShipmentRow> = {}): ShipmentRow => ({
  id,
  number: `SJ/CNTG/12-2026/${id}`,
  producer: { id: 'p-1', code: 'CNTG', name: 'Cantiga' },
  status: 'siap_jalan',
  batch: 'Batch 1 · 17 Nov 2026',
  poNumbers: ['PO.001/CNTG/FLEXO/2026'],
  cartons: { printed: 2, delivered: 0, open: 2, withdrawn: 0 },
  printed: { at: printedAt, by: 'Admin Uji', note: null },
  delivered: null,
  cancelled: null,
  files: [],
  reprint: null,
  version: 1,
  ...overrides,
})

test('kunci panel cetak berganti sesudah surat jalan baru dicetak, tidak saat validasi atau batal', () => {
  const first = shipmentRow('001', '2026-12-03T03:00:00.000Z')
  const before = printRoundKey([first])
  assert.notEqual(printRoundKey([shipmentRow('002', '2026-12-03T04:00:00.000Z'), first]), before)
  assert.equal(printRoundKey([{ ...first, status: 'terkirim', delivered: { at: '2026-12-03T05:00:00.000Z', by: 'Admin Uji', note: null }, version: 2 }]), before)
  assert.equal(printRoundKey([{ ...first, status: 'batal', version: 2 }]), before)
  assert.notEqual(printRoundKey([]), before)
})
