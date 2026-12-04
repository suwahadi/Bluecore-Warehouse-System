import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ShipmentSheetPages } from '@/app/pengiriman/sheet-print'
import type { ShipmentSheet } from '@/domain/shipping/sheet'

const sheet: ShipmentSheet = {
  number: 'SJ/CNTG/11-2026/002',
  printedAt: '2026-11-18T03:00:00.000Z',
  batch: 'Batch 1 · 17 Nov 2026',
  note: null,
  sender: { name: 'CV. Uji Kirim', address: 'Jl. Contoh No. 1, Bogor', phone: '0800-0000-0001' },
  recipient: { name: 'Gudang Uji', contact: 'Petugas Uji', address: 'Jl. Contoh No. 2, Tangerang', phone: '0800-0000-0002' },
  rows: [{ poNumber: 'PO.002/CNTG/FLEXO/2026', product: 'Probiomax', variant: '500 ml', count: 2, cartons: '1–2/25' }],
}

const render = (value: ShipmentSheet): string => renderToStaticMarkup(createElement(ShipmentSheetPages, { sheet: value }))

const count = (text: string, part: string): number => text.split(part).length - 1

test('lembar satu PO: dua salinan, nomor PO dipecah, enam baris, tanpa atribut style', () => {
  const markup = render(sheet)
  assert.ok(markup.indexOf('Asli – Penerima') < markup.indexOf('Arsip – Pengirim'))
  assert.ok(markup.includes('SJ/CNTG/11-2026/002 · Asli – Penerima · Halaman 1 / 1'))
  assert.ok(markup.includes('SJ/CNTG/11-2026/002 · Arsip – Pengirim · Halaman 1 / 1'))
  assert.ok(markup.includes('PO.002/<wbr/>CNTG/<wbr/>FLEXO/<wbr/>2026'))
  const bodies = markup.split('<tbody>').slice(1).map(part => part.split('</tbody>')[0] ?? '')
  assert.deepEqual(
    bodies.map(body => count(body, '<tr')),
    [6, 6],
  )
  for (const text of ['Dengan ini dikirimkan barang-barang sebagai berikut:', 'Pengantar / Sopir,', 'src="/surat-jalan/kop.jpg"', 'SURAT JALAN', 'Probiomax 500 ml', '1–2/25', 'Batch 1 · 17 Nov 2026', '18 November 2026', 'Gudang Uji (Petugas Uji)', 'Jl. Contoh No. 1, Bogor · 0800-0000-0001']) {
    assert.ok(markup.includes(text), text)
  }
  assert.ok(!markup.includes('style='))
  assert.ok(!markup.includes('<!-- -->'))
})

test('lembar 13 PO: tanda tangan hanya di halaman terakhir dan halaman pertama bersambung', () => {
  const rows = Array.from({ length: 13 }, (_, at) => ({ poNumber: `PO.${String(at + 1).padStart(3, '0')}/CNTG/FLEXO/2026`, product: 'Probiomax', variant: '500 ml', count: 1, cartons: '1/5' }))
  const markup = render({ ...sheet, batch: null, rows })
  assert.equal(count(markup, 'Bersambung ke halaman berikutnya.'), 2)
  assert.equal(count(markup, '<span>Penerima,</span>'), 2)
  assert.equal(count(markup, 'DARI (Pengirim)'), 2)
  assert.ok(markup.includes('Lihat tabel (13 PO)'))
  assert.ok(markup.includes('SJ/CNTG/11-2026/002 · Arsip – Pengirim · Halaman 2 / 2'))
})
