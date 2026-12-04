import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchCell, cartonRanges, recipientReady, senderName, senderReady, sheetDate, sheetPages, type SheetRow, type ShipmentSheet } from '@/domain/shipping/sheet'

const row = (n: number): SheetRow => ({ poNumber: `PO.${String(n).padStart(3, '0')}/CNTG/FLEXO/2026`, product: 'Probiomax', variant: '500 ml', count: 1, cartons: '1/25' })

test('rentang kardus urut, unik, berurutan menjadi a–b, lalu /total', () => {
  assert.equal(cartonRanges([3, 1, 2, 7, 2], 25), '1–3, 7/25')
  assert.equal(cartonRanges([5], 5), '5/5')
})

test('satu baris: satu halaman diisi baris kosong bernomor sampai 6', () => {
  const [page, ...rest] = sheetPages([row(1)])
  assert.equal(rest.length, 0)
  assert.deepEqual(
    page?.rows.map(item => item.no),
    [1, 2, 3, 4, 5, 6],
  )
  assert.equal(page?.rows[1]?.row, null)
  assert.equal(page?.first && page.last, true)
})

test('13 baris: halaman 1 berisi 12 baris, halaman 2 berisi baris 13 dan isian sampai 6', () => {
  const pages = sheetPages(Array.from({ length: 13 }, (_, i) => row(i + 1)))
  assert.equal(pages.length, 2)
  assert.equal(pages[0]?.rows.length, 12)
  assert.equal(pages[0]?.last, false)
  assert.deepEqual(
    pages[1]?.rows.map(item => item.no),
    [13, 14, 15, 16, 17, 18],
  )
  assert.equal(pages[1]?.pages, 2)
})

test('nama pengirim: nama surat jalan, lalu nama label, lalu nama produsen huruf besar', () => {
  assert.equal(senderName({ name: 'CV. Uji Kirim', address: null, phone: null }, 'LABEL UJI', 'Cantiga'), 'CV. Uji Kirim')
  assert.equal(senderName({ name: '', address: null, phone: null }, 'LABEL UJI', 'Cantiga'), 'LABEL UJI')
  assert.equal(senderName({ name: null, address: null, phone: null }, null, 'Cantiga'), 'CANTIGA')
})

test('syarat cetak: pengirim beralamat dan bertelp, penerima bernama dan beralamat', () => {
  assert.equal(senderReady({ name: null, address: 'Jl. Contoh 1', phone: '0800' }), true)
  assert.equal(senderReady({ name: 'CV', address: 'Jl. Contoh 1', phone: ' ' }), false)
  assert.equal(recipientReady(null), false)
  assert.equal(recipientReady({ name: 'Gudang Uji', contact: '', address: 'Jl. Contoh 2', phone: '' }), true)
})

test('Nomor Batch: batch, atau nomor PO bila 3 atau kurang, atau Lihat tabel', () => {
  const sheet = (batch: string | null, count: number): ShipmentSheet => ({
    number: 'SJ/CNTG/11-2026/001',
    printedAt: '2026-11-18T03:00:00.000Z',
    batch,
    note: null,
    sender: { name: 'S', address: 'A', phone: 'P' },
    recipient: { name: 'R', contact: 'K', address: 'A', phone: 'P' },
    rows: Array.from({ length: count }, (_, i) => row(i + 1)),
  })
  assert.equal(batchCell(sheet('Batch 1 · 17 Nov 2026', 4)), 'Batch 1 · 17 Nov 2026')
  assert.equal(batchCell(sheet(null, 2)), 'PO.001/CNTG/FLEXO/2026, PO.002/CNTG/FLEXO/2026')
  assert.equal(batchCell(sheet(null, 4)), 'Lihat tabel (4 PO)')
  assert.equal(sheetDate('2026-11-30T17:30:00.000Z'), '1 Desember 2026')
})
