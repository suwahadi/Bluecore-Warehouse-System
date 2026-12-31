import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glyphReference } from '@/app/pengiriman/glyph-shapes'
import { PDF_LOCKED, PDF_NOT_PDF, readPdf } from '@/app/pengiriman/pdf-text'
import { dropArchiveCopy, readSjDocument, SJ_TITLE } from '@/domain/shipping/sj-text'
import { adobeSuratJalan, liberationFonts } from '../support/drawn-font-pdf'
import { buildPdf, chromeRun, embeddedFontPdf, flate, glyphCodes, shapedRun, toUnicode, type RunPart } from '../support/pdf-fixtures'

const latin1 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'latin1'))

const chromeLike = () => {
  const lines = ['SURAT JALAN', 'SJ/CNTG/12-2026/008', 'PO.0028/', 'CNTG/', 'FLEXO/2026']
  const codes = glyphCodes(lines.join(''))
  const content = lines.map((line, at) => chromeRun('F6', 12, 50, 100 + at * 20, line, codes)).join('')
  return buildPdf([
    { id: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, dict: '<< /Type /Pages /Count 1 /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /ProcSet [/PDF /Text] /Font << /F6 4 0 R >> >> /Contents 6 0 R >>' },
    { id: 4, dict: '<< /Type /Font /Subtype /Type0 /BaseFont /Uji /Encoding /Identity-H /ToUnicode 5 0 R >>' },
    { id: 5, dict: '<< /Filter /FlateDecode >>', stream: flate(toUnicode(codes)) },
    { id: 6, dict: '<< /Filter /FlateDecode >>', stream: flate(content) },
  ])
}

test('bukan PDF ditolak dengan pesan prototipe', () => {
  assert.throws(() => readPdf(latin1('GIF89a bukan pdf')), { message: PDF_NOT_PDF })
})

test('PDF terkunci password ditolak', () => {
  const locked = buildPdf([{ id: 1, dict: '<< /Type /Catalog >>' }], '/Root 1 0 R /Encrypt 9 0 R')
  assert.throws(() => readPdf(locked), { message: PDF_LOCKED })
})

test('teks per huruf gaya Chrome dengan CMap ToUnicode terbaca per baris', () => {
  const pdf = readPdf(chromeLike())
  assert.equal(pdf.pages, 1)
  assert.equal(pdf.text, 'SURAT JALAN\nSJ/CNTG/12-2026/008\nPO.0028/\nCNTG/\nFLEXO/2026\n\f')
})

test('halaman dan font di dalam object stream tetap terbaca', () => {
  const codes = glyphCodes('Nomor PO')
  const inner = ['<< /Type /Pages /Count 1 /Kids [3 0 R] >>', '<< /Type /Page /Parent 2 0 R /Resources 7 0 R /Contents 6 0 R >>', '<< /Type /Font /Subtype /Type0 /ToUnicode 5 0 R >>', '<< /Font << /F1 4 0 R >> >>']
  const ids = [2, 3, 4, 7]
  const offsets: number[] = []
  let body = ''
  for (const dict of inner) {
    offsets.push(body.length)
    body += `${dict}\n`
  }
  const header = ids.map((id, at) => `${id} ${offsets[at]}`).join(' ')
  const pdf = buildPdf([
    { id: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 8, dict: `<< /Type /ObjStm /N 4 /First ${header.length + 1} /Filter /FlateDecode >>`, stream: flate(`${header}\n${body}`) },
    { id: 5, dict: '<< >>', stream: latin1(toUnicode(codes)) },
    { id: 6, dict: '<< /Filter /FlateDecode >>', stream: flate(chromeRun('F1', 10, 0, 0, 'Nomor PO', codes)) },
  ])
  assert.equal(readPdf(pdf).text, 'Nomor PO\n\f')
})

test('font sederhana, string literal dengan escape, TJ dengan jarak besar, dan T* terbaca', () => {
  const content = 'BT /F1 10 Tf 0 0 Td (Kotak \\(DARI\\)) Tj T* [(Nama)-400(Barang)] TJ ET'
  const pdf = buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents [6 0 R] >>' },
    { id: 4, dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' },
    { id: 6, dict: '<< >>', stream: latin1(content) },
  ])
  assert.equal(readPdf(pdf).text, 'Kotak (DARI)\nNama Barang\n\f')
})

test('PDF cetakan Chrome dari lembar surat jalan web terbaca utuh', () => {
  const pdf = readPdf(new Uint8Array(readFileSync(new URL('../support/surat-jalan-chrome.pdf', import.meta.url))))
  assert.equal(pdf.pages, 2)
  const doc = readSjDocument(dropArchiveCopy(pdf.text))
  assert.equal(doc.title, true)
  assert.equal(doc.parties, true)
  assert.equal(doc.table, true)
  assert.deepEqual(doc.numbers, ['SJ/CNTG/12-2026/008'])
  assert.deepEqual(doc.poNumbers, ['PO.0028/CNTG/FLEXO/2026', 'PO.0031/CNTG/FLEXO/2026'])
  assert.deepEqual(
    doc.ranges.map(range => `${range.po} ${range.index}/${range.total}`),
    ['PO.0028/CNTG/FLEXO/2026 1/25', 'PO.0028/CNTG/FLEXO/2026 2/25', 'PO.0028/CNTG/FLEXO/2026 3/25', 'PO.0028/CNTG/FLEXO/2026 5/25', 'PO.0031/CNTG/FLEXO/2026 1/2', 'PO.0031/CNTG/FLEXO/2026 2/2'],
  )
})

test('panjang stream berupa referensi objek (Firefox, macOS) tidak memotong isi stream', () => {
  const lines = ['SURAT JALAN', 'SJ/CNTG/12-2026/008']
  const codes = glyphCodes(lines.join(''))
  const content = lines.map((line, at) => chromeRun('F6', 12, 50, 100 + at * 20, line, codes)).join('')
  const unicode = flate(toUnicode(codes))
  const stream = flate(content)
  const pdf = buildPdf([
    { id: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, dict: '<< /Type /Pages /Count 1 /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F6 4 0 R >> >> /Contents 6 0 R >>' },
    { id: 4, dict: '<< /Type /Font /Subtype /Type0 /ToUnicode 5 0 R >>' },
    { id: 5, dict: '<< /Filter /FlateDecode >>', stream: unicode, length: '12 0 R' },
    { id: 6, dict: '<< /Filter /FlateDecode >>', stream, length: '13 0 R' },
    { id: 12, dict: String(unicode.byteLength) },
    { id: 13, dict: String(stream.byteLength) },
  ])
  assert.equal(readPdf(pdf).text, 'SURAT JALAN\nSJ/CNTG/12-2026/008\n\f')
})

test('PDF printer Adobe dengan huruf Type3 berupa gambar vektor terbaca persis dari bentuk hurufnya', () => {
  const pdf = adobeSuratJalan()
  const plain = readPdf(pdf)
  assert.equal(plain.drawnFonts, true)
  assert.equal(SJ_TITLE.test(plain.text), false)
  const lines = readPdf(pdf, glyphReference(liberationFonts())).text.replace(/\f$/, '').split('\n')
  for (const expected of [
    'CANTIGA',
    'Jl. Contoh Uji No. 1, Kota Uji · 0800-0000-0001 SURAT JALAN',
    'No. Surat SJ/CNTG/12-2026/005',
    'DARI (Pengirim) KEPADA (Penerima)',
    'No Nama Barang Jumlah Satuan Kardus Nomor PO',
    '1 Amino Grow 1000 ml 2 Kardus 1, 3/5 PO.0068/CNTG/FLEXO/2026',
    'SJ/CNTG/12-2026/005 · Asli – Penerima · Halaman 1 / 1',
  ])
    assert.ok(lines.includes(expected), `${expected}\n${lines.join('\n')}`)
})

test('PDF berhuruf biasa tidak ditandai berhuruf gambar', () => {
  assert.equal(readPdf(new Uint8Array(readFileSync(new URL('../support/surat-jalan-chrome.pdf', import.meta.url)))).drawnFonts, false)
})

const ARIAL: Record<string, number> = { P: 667, O: 778, '.': 278, '/': 278, ' ': 278, C: 722, N: 722, T: 611, G: 778, F: 611, L: 556, E: 667, X: 667, V: 667, M: 833, r: 333, b: 556, i: 222, u: 556, s: 500, K: 667, a: 556, d: 556 }

const arialWidth = (char: string): number => ARIAL[char] ?? 556

const PRINTED = 'PO.00112/CNTG/FLEXO/2027 MGLV Produk Kardus 3456789'

const printedCodes = glyphCodes(PRINTED)

const widthsPerCode = `/DW 1000 /W [${[...printedCodes].map(([char, code]) => `${code} [${arialWidth(char)}]`).join(' ')}]`

const printedLine = (cells: ReadonlyArray<{ x: number; size?: number; parts: RunPart[] }>, metrics = widthsPerCode) =>
  readPdf(embeddedFontPdf(cells.map(cell => shapedRun('F7', cell.size ?? 12, cell.x, 550, cell.parts, printedCodes)).join(''), printedCodes, metrics)).text

test('nomor PO yang dipotong Chrome di pasangan angka 11 tetap satu nomor', () => {
  const text = printedLine([
    { x: 496.78, parts: [{ x: 0, text: 'PO.001' }, { x: 39.802734, text: '12/' }] },
    { x: 553.27, parts: [{ x: 0, text: 'CNTG/' }] },
    { x: 590.61, parts: [{ x: 0, text: 'FLEXO/' }] },
    { x: 633.3, parts: [{ x: 0, text: '2027' }] },
  ])
  assert.equal(text, 'PO.00112/CNTG/FLEXO/2027\n\f')
  assert.deepEqual(readSjDocument(text).poNumbers, ['PO.00112/CNTG/FLEXO/2027'])
})

test('kode produsen yang hurufnya dirapatkan Chrome tetap satu kata', () => {
  assert.equal(printedLine([{ x: 100, parts: [{ x: 0, text: 'MGL' }, { x: 25.11, text: 'V/' }] }]), 'MGLV/\n\f')
})

test('sel yang berdekatan dipisah spasi walau sel sebelumnya berisi potongan panjang', () => {
  const text = printedLine([
    { x: 40, parts: [{ x: 0, text: 'PO.001' }, { x: 39.802734, text: '12/' }] },
    { x: 120, size: 12.66, parts: [{ x: 0, text: '4' }] },
    { x: 134, parts: [{ x: 0, text: 'Produk' }] },
  ])
  assert.equal(text, 'PO.00112/ 4 Produk\n\f')
})

test('potongan yang melompat mundur di baris yang sama dipisah spasi', () => {
  assert.equal(printedLine([{ x: 300, parts: [{ x: 0, text: 'Kardus' }, { x: -120, text: 'Produk' }] }]), 'Kardus Produk\n\f')
})

test('lebar huruf berbentuk rentang dan lebar bawaan font dipakai', () => {
  const digits = [...printedCodes].filter(([char]) => /\d/.test(char)).map(([, code]) => code)
  const others = [...printedCodes].filter(([char]) => !/[\dP]/.test(char)).map(([char, code]) => `${code} [${arialWidth(char)}]`)
  const metrics = `/DW 667 /W [${others.join(' ')} ${digits.map(code => `${code} ${code} 556`).join(' ')}]`
  assert.equal(printedLine([{ x: 0, parts: [{ x: 0, text: 'PO.001' }, { x: 39.802734, text: '12/' }] }], metrics), 'PO.00112/\n\f')
})
