import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canonicalPo, dropArchiveCopy, readSjDocument } from '@/domain/shipping/sj-text'

const PDF_TEXT = [
  'Asli – Penerima',
  'CV. CONTOH UJI',
  'Jl. Contoh Uji No. 1, Kota Uji · 0800-0000-0001',
  'SURAT JALAN',
  'No. Surat',
  'SJ/CNTG/12-2026/008',
  'Nomor Batch',
  'PO.0028/CNTG/FLEXO/2026, PO.0031/CNTG/FLEXO/2026',
  'DARI (Pengirim)',
  'KEPADA (Penerima)',
  'No',
  'Nama Barang',
  'Jumlah',
  'Satuan',
  'Kardus',
  'Nomor PO',
  '1',
  'Probiomax 500 ml',
  '4',
  'Kardus',
  '1–3, 5/25',
  'PO.0028/',
  'CNTG/',
  'FLEXO/2026',
  '2',
  'Produk Uji 250 ml',
  '2',
  'Kardus',
  '1–2/2',
  'PO.0031/',
  'CNTG/',
  'FLEXO/2026',
  'SJ/CNTG/12-2026/008 · Asli – Penerima · Halaman 1 / 1',
].join('\n')

const OCR_TEXT = [
  'SURAT JALAN',
  'No. Surat SJ / CNTG / 12 - 2026 / 008',
  'DARI (Pengirim) KEPADA (Penerima)',
  'No Nama Barang Jumlah Satuan Kardus Nomor PO',
  '1 Probiomax 500 ml 4 Kardus 1-3 , 5 / 25 P O. 0O28/CNTG/',
  'FLEXO/2026',
].join('\n')

test('teks PDF cetakan sistem: judul, nomor, kotak, tabel, dan nomor PO terbaca', () => {
  const doc = readSjDocument(PDF_TEXT)
  assert.equal(doc.title, true)
  assert.deepEqual(doc.numbers, ['SJ/CNTG/12-2026/008'])
  assert.equal(doc.parties, true)
  assert.equal(doc.table, true)
  assert.deepEqual(doc.poNumbers, ['PO.0028/CNTG/FLEXO/2026', 'PO.0031/CNTG/FLEXO/2026'])
})

test('rentang kardus dipasangkan dengan nomor PO di baris yang sama, bukan PO di sel Nomor Batch', () => {
  assert.deepEqual(readSjDocument(PDF_TEXT).ranges, [
    { po: 'PO.0028/CNTG/FLEXO/2026', index: 1, total: 25 },
    { po: 'PO.0028/CNTG/FLEXO/2026', index: 2, total: 25 },
    { po: 'PO.0028/CNTG/FLEXO/2026', index: 3, total: 25 },
    { po: 'PO.0028/CNTG/FLEXO/2026', index: 5, total: 25 },
    { po: 'PO.0031/CNTG/FLEXO/2026', index: 1, total: 2 },
    { po: 'PO.0031/CNTG/FLEXO/2026', index: 2, total: 2 },
  ])
})

test('teks OCR dengan spasi, tanda hubung biasa, dan huruf O di nomor PO tetap terbaca', () => {
  const doc = readSjDocument(OCR_TEXT)
  assert.deepEqual(doc.numbers, ['SJ/CNTG/12-2026/008'])
  assert.deepEqual(doc.poNumbers, ['PO.0028/CNTG/FLEXO/2026'])
  assert.deepEqual(
    doc.ranges.map(range => range.index),
    [1, 2, 3, 5],
  )
})

test('kode kardus dibaca dengan atau tanpa tanda hubung, dan setiap kemunculan dihitung', () => {
  assert.deepEqual(readSjDocument('Kode CNTG-26-0028-001, CNTG 26 0028 002 dan CNTG-26-0028-001').codes, ['CNTG-26-0028-001', 'CNTG-26-0028-002', 'CNTG-26-0028-001'])
})

test('dokumen lain: tidak ada judul, kotak, tabel, maupun nomor', () => {
  const doc = readSjDocument('INVOICE\nNo. INV/2026/001\nTotal Rp 1.000.000')
  assert.equal(doc.title, false)
  assert.deepEqual(doc.numbers, [])
  assert.equal(doc.parties, false)
  assert.equal(doc.table, false)
  assert.deepEqual(doc.ranges, [])
})

test('jumlah huruf dihitung untuk menolak foto yang tidak terbaca', () => {
  assert.equal(readSjDocument('ab 12 c').letters, 3)
})

test('nomor surat jalan berbeda yang terbaca dicatat semua, tanpa duplikat', () => {
  assert.deepEqual(readSjDocument('SJ/CNTG/12-2026/008 SJ/CNTG/12-2026/008 SJ/CNTG/12-2026/006').numbers, ['SJ/CNTG/12-2026/008', 'SJ/CNTG/12-2026/006'])
})

test('nomor PO kanonik: huruf besar, tanpa spasi, awalan PO.', () => {
  assert.equal(canonicalPo('po 0028 / cntg / flexo / 2026'), 'PO.0028/CNTG/FLEXO/2026')
})

test('salinan Arsip dibuang bila kedua salinan ada, supaya kardus tidak terhitung dua kali', () => {
  const both = 'Asli – Penerima\nKardus 1/2\fArsip – Pengirim\nKardus 1/2'
  assert.equal(dropArchiveCopy(both), 'Asli – Penerima\nKardus 1/2')
  assert.equal(dropArchiveCopy('Arsip - Pengirim\nKardus 1/2'), 'Arsip - Pengirim\nKardus 1/2')
})

test('kata yang diawali PO atau POO tanpa angka bukan nomor PO', () => {
  assert.deepEqual(readSjDocument('POOL Kardus POS PO.OK Nomor PO\n1').poNumbers, [])
})

test('P0. dengan angka nol dibaca sebagai PO., dan rentang tanpa nomor PO dicatat terpisah', () => {
  const read = readSjDocument('1 Probiomax 500 ml 3 Kardus 1-3/25 P0.0028/CNTG/FLEXO/2026')
  assert.deepEqual(read.poNumbers, ['PO.0028/CNTG/FLEXO/2026'])
  assert.equal(read.ranges.length, 3)
  const loose = readSjDocument('Kardus 1-3, 5/25 Kardus 1-2/2 PO.0031/CNTG/FLEXO/2026')
  assert.deepEqual(loose.ranges.map(range => `${range.po} ${range.index}/${range.total}`), ['PO.0031/CNTG/FLEXO/2026 1/2', 'PO.0031/CNTG/FLEXO/2026 2/2'])
  assert.deepEqual(loose.loose, [{ list: '1-3, 5', total: 25 }])
})

test('kode kardus berakhiran terbitan terbaca utuh di dokumen', () => {
  assert.deepEqual(readSjDocument('Kode CNTG-26-0047-001-2, CNTG-26-0047-002').codes, ['CNTG-26-0047-001-2', 'CNTG-26-0047-002'])
})
