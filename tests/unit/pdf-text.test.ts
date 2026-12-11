import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PDF_LOCKED, PDF_NOT_PDF, readPdf } from '@/app/pengiriman/pdf-text'
import { dropArchiveCopy, readSjDocument } from '@/domain/shipping/sj-text'
import { buildPdf, chromeRun, flate, glyphCodes, jpegHeader, toUnicode } from '../support/pdf-fixtures'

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

test('gambar JPEG minimal 400×400 diambil untuk OCR, gambar kecil dilewati', () => {
  const pdf = buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R >>' },
    { id: 4, dict: '<< /Type /XObject /Subtype /Image /Width 1200 /Height 1600 /Filter /DCTDecode >>', stream: jpegHeader },
    { id: 5, dict: '<< /Type /XObject /Subtype /Image /Width 80 /Height 80 /Filter /DCTDecode >>', stream: jpegHeader },
  ])
  const read = readPdf(pdf)
  assert.equal(read.images.length, 1)
  assert.deepEqual([...(read.images[0] ?? [])], [...jpegHeader])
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
