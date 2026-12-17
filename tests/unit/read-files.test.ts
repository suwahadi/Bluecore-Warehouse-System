import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glyphReference, type GlyphReference } from '@/app/pengiriman/glyph-shapes'
import { PDF_LOCKED } from '@/app/pengiriman/pdf-text'
import { isLoadProblem, NOT_READABLE, OCR_FAILED, PDF_EMPTY, READ_FAILED, READER_FAILED, readProblem, readSjFiles, type GlyphLoad, type OcrRun, type PdfRender } from '@/app/pengiriman/read-files'
import { readSjDocument } from '@/domain/shipping/sj-text'
import { adobeSuratJalan, liberationFonts } from '../support/drawn-font-pdf'
import { buildPdf, jpegHeader } from '../support/pdf-fixtures'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

const chromePdf = () => new File([new Uint8Array(readFileSync(new URL('../support/surat-jalan-chrome.pdf', import.meta.url)))], 'sj.pdf', { type: 'application/pdf' })

const RENDERED = new Blob([PNG], { type: 'image/png' })

const REFERENCE: GlyphReference = glyphReference(liberationFonts())

const recorder = (texts: string[], pageCount = 1, glyphs: GlyphLoad = async () => REFERENCE) => {
  const calls: Blob[][] = []
  const rendered: Uint8Array[] = []
  let glyphLoads = 0
  const ocr: OcrRun = async (images, onProgress) => {
    calls.push(images)
    onProgress(55)
    return texts
  }
  const render: PdfRender = async pdf => {
    rendered.push(pdf)
    return Array.from({ length: pageCount }, () => RENDERED)
  }
  const countedGlyphs: GlyphLoad = () => {
    glyphLoads += 1
    return glyphs()
  }
  return { calls, rendered, glyphLoads: () => glyphLoads, readers: { ocr, render, glyphs: countedGlyphs } }
}

test('PDF digital dibaca dari teksnya tanpa OCR, salinan Arsip dibuang', async () => {
  const { calls, rendered, glyphLoads, readers } = recorder([])
  const reading = await readSjFiles([chromePdf()], readers, () => undefined)
  assert.equal(reading.method, 'pdf')
  assert.equal(reading.pages, 2)
  assert.equal(calls.length, 0)
  assert.equal(rendered.length, 0)
  assert.equal(glyphLoads(), 0)
  assert.ok(reading.text.includes('Asli – Penerima'))
  assert.ok(!reading.text.includes('Arsip – Pengirim'))
})

test('foto dibaca dengan OCR, progres diteruskan', async () => {
  const { calls, rendered, readers } = recorder(['SURAT JALAN dari foto'])
  const progress: number[] = []
  const reading = await readSjFiles([new File([PNG], 'foto.png', { type: 'image/png' })], readers, value => progress.push(value))
  assert.deepEqual(reading, { text: 'SURAT JALAN dari foto', pages: 1, method: 'ocr' })
  assert.equal(calls[0]?.length, 1)
  assert.equal(rendered.length, 0)
  assert.deepEqual(progress, [55])
})

test('PDF hasil scan tanpa teks: halamannya digambar lalu dibaca OCR', async () => {
  const scan = buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R >>' },
    { id: 4, dict: '<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /Filter /JBIG2Decode >>', stream: jpegHeader },
  ])
  const { calls, rendered, readers } = recorder(['SURAT JALAN hasil scan'])
  const reading = await readSjFiles([new File([scan], 'scan.pdf')], readers, () => undefined)
  assert.deepEqual(reading, { text: 'SURAT JALAN hasil scan', pages: 1, method: 'ocr' })
  assert.deepEqual([...(rendered[0] ?? [])], [...scan])
  assert.deepEqual(calls, [[RENDERED]])
})

test('PDF tanpa halaman yang bisa digambar ditolak', async () => {
  const empty = buildPdf([{ id: 2, dict: '<< /Type /Pages /Kids [] >>' }])
  await assert.rejects(readSjFiles([new File([empty], 'kosong.pdf')], recorder([], 0).readers, () => undefined), { message: PDF_EMPTY })
})

test('file selain PDF, PNG, atau JPG ditolak sebelum dibaca', async () => {
  await assert.rejects(readSjFiles([new File([new Uint8Array([0x47, 0x49, 0x46, 0x38])], 'animasi.gif')], recorder([]).readers, () => undefined), { message: NOT_READABLE })
})

test('beberapa file digabung per halaman sesuai urutan file', async () => {
  const { readers } = recorder(['halaman foto'])
  const reading = await readSjFiles([chromePdf(), new File([jpegHeader], 'hal2.jpg')], readers, () => undefined)
  assert.equal(reading.method, 'ocr')
  assert.equal(reading.pages, 3)
  assert.ok(reading.text.endsWith('halaman foto'))
})

test('galat pembacaan yang dikenal diteruskan, galat teknis menjadi pesan umum', () => {
  for (const message of [PDF_LOCKED, NOT_READABLE, PDF_EMPTY, OCR_FAILED, READER_FAILED]) assert.equal(readProblem(new Error(message)), message)
  assert.equal(readProblem(new Error('invalid zlib data')), READ_FAILED)
  assert.equal(readProblem('network'), READ_FAILED)
})

const textPdf = (text: string, font = '<< /Type /Font /Subtype /Type1 >>') =>
  buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>' },
    { id: 5, dict: font },
    { id: 6, dict: '<< >>', stream: new Uint8Array(Buffer.from(`BT /F1 10 Tf 0 0 Td (${text}) Tj ET`, 'latin1')) },
  ])

test('PDF scan dengan lapisan teks tanpa judul surat jalan dibaca ulang dengan OCR dari halaman yang digambar', async () => {
  const { calls, readers } = recorder(['SURAT JALAN hasil OCR'])
  const reading = await readSjFiles([new File([textPdf('Dipindai dengan aplikasi pemindai dokumen')], 'scan.pdf')], readers, () => undefined)
  assert.deepEqual(reading, { text: 'SURAT JALAN hasil OCR', pages: 1, method: 'ocr' })
  assert.equal(calls.length, 1)
})

test('PDF berteks bukan surat jalan tetap memakai teksnya bila OCR halamannya juga tanpa judul', async () => {
  const { readers } = recorder(['logo'])
  const reading = await readSjFiles([new File([textPdf('INVOICE nomor faktur pembelian barang')], 'faktur.pdf')], readers, () => undefined)
  assert.equal(reading.method, 'pdf')
  assert.ok(reading.text.includes('INVOICE nomor faktur'))
})

test('huruf Type3 yang bentuknya tidak bisa dibaca tetap dibaca OCR dari halaman yang digambar', async () => {
  const type3 = '<< /Type /Font /Subtype /Type3 /Encoding << /Type /Encoding /Differences [0 /0 /1 /2 /3 /4 /5 /6 /7 /8 /9] >> /FontMatrix [1 0 0 1 0 0] >>'
  const glyphs = '!"#$%&\'\\(\\)*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const { calls, readers } = recorder(['SURAT JALAN\nNo. Surat SJ/CNTG/12-2026/003'], 2)
  const reading = await readSjFiles([new File([textPdf(glyphs, type3)], 'Pengiriman · Bluecore.pdf')], readers, () => undefined)
  assert.equal(reading.method, 'ocr')
  assert.equal(calls[0]?.length, 2)
  assert.ok(reading.text.includes('SJ/CNTG/12-2026/003'))
})

const adobePdf = () => new File([adobeSuratJalan()], 'Surat jalan.pdf', { type: 'application/pdf' })

test('PDF printer Adobe dibaca persis dari bentuk hurufnya tanpa menggambar halaman dan tanpa OCR', async () => {
  const { calls, rendered, glyphLoads, readers } = recorder(['tidak dipakai'])
  const reading = await readSjFiles([adobePdf()], readers, () => undefined)
  assert.equal(reading.method, 'pdf')
  assert.equal(reading.pages, 1)
  assert.equal(glyphLoads(), 1)
  assert.equal(rendered.length, 0)
  assert.equal(calls.length, 0)
  const doc = readSjDocument(reading.text)
  assert.deepEqual(
    { title: doc.title, parties: doc.parties, table: doc.table, numbers: doc.numbers, poNumbers: doc.poNumbers },
    { title: true, parties: true, table: true, numbers: ['SJ/CNTG/12-2026/005'], poNumbers: ['PO.0068/CNTG/FLEXO/2026'] },
  )
  assert.deepEqual([...new Set(doc.ranges.map(range => `${range.index}/${range.total}`))], ['1/5', '3/5'])
})

test('PDF printer Adobe yang sama selalu menghasilkan teks yang sama', async () => {
  const texts = new Set<string>()
  for (let attempt = 0; attempt < 3; attempt += 1) texts.add((await readSjFiles([adobePdf()], recorder([]).readers, () => undefined)).text)
  assert.equal(texts.size, 1)
})

test('bila acuan bentuk huruf gagal dimuat, PDF printer Adobe tidak dinilai dari OCR dan dilaporkan sebagai gangguan koneksi', async () => {
  const { calls, rendered, readers } = recorder(['SURAT JALAN hasil OCR'], 1, async () => {
    throw new Error('jaringan putus')
  })
  await assert.rejects(readSjFiles([adobePdf()], readers, () => undefined), { message: READER_FAILED })
  assert.equal(rendered.length, 0)
  assert.equal(calls.length, 0)
})

test('pembaca yang gagal dimuat dibedakan dari file yang ditolak', () => {
  assert.equal(isLoadProblem(READER_FAILED), true)
  assert.equal(isLoadProblem(OCR_FAILED), true)
  for (const message of [READ_FAILED, NOT_READABLE, PDF_EMPTY, PDF_LOCKED]) assert.equal(isLoadProblem(message), false)
})
