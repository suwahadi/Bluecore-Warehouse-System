import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PDF_LOCKED } from '@/app/pengiriman/pdf-text'
import { NOT_READABLE, OCR_FAILED, PDF_EMPTY, READ_FAILED, readProblem, readSjFiles, type OcrRun } from '@/app/pengiriman/read-files'
import { buildPdf, jpegHeader } from '../support/pdf-fixtures'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

const chromePdf = () => new File([new Uint8Array(readFileSync(new URL('../support/surat-jalan-chrome.pdf', import.meta.url)))], 'sj.pdf', { type: 'application/pdf' })

const recorder = (texts: string[]) => {
  const calls: Blob[][] = []
  const ocr: OcrRun = async (images, onProgress) => {
    calls.push(images)
    onProgress(55)
    return texts
  }
  return { calls, ocr }
}

test('PDF digital dibaca dari teksnya tanpa OCR, salinan Arsip dibuang', async () => {
  const { calls, ocr } = recorder([])
  const reading = await readSjFiles([chromePdf()], ocr, () => undefined)
  assert.equal(reading.method, 'pdf')
  assert.equal(reading.pages, 2)
  assert.equal(calls.length, 0)
  assert.ok(reading.text.includes('Asli – Penerima'))
  assert.ok(!reading.text.includes('Arsip – Pengirim'))
})

test('foto dibaca dengan OCR, progres diteruskan', async () => {
  const { calls, ocr } = recorder(['SURAT JALAN dari foto'])
  const progress: number[] = []
  const reading = await readSjFiles([new File([PNG], 'foto.png', { type: 'image/png' })], ocr, value => progress.push(value))
  assert.deepEqual(reading, { text: 'SURAT JALAN dari foto', pages: 1, method: 'ocr' })
  assert.equal(calls[0]?.length, 1)
  assert.deepEqual(progress, [55])
})

test('PDF hasil scan tanpa teks: gambar JPEG di dalamnya dibaca OCR', async () => {
  const scan = buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R >>' },
    { id: 4, dict: '<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /Filter /DCTDecode >>', stream: jpegHeader },
  ])
  const { calls, ocr } = recorder(['SURAT JALAN hasil scan'])
  const reading = await readSjFiles([new File([scan], 'scan.pdf')], ocr, () => undefined)
  assert.equal(reading.method, 'ocr')
  assert.equal(reading.pages, 1)
  const [image] = calls[0] ?? []
  assert.equal(image?.type, 'image/jpeg')
  assert.deepEqual([...new Uint8Array((await image?.arrayBuffer()) ?? new ArrayBuffer(0))], [...jpegHeader])
})

test('PDF tanpa teks dan tanpa gambar ditolak', async () => {
  const empty = buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R >>' },
  ])
  await assert.rejects(readSjFiles([new File([empty], 'kosong.pdf')], recorder([]).ocr, () => undefined), { message: PDF_EMPTY })
})

test('file selain PDF, PNG, atau JPG ditolak sebelum dibaca', async () => {
  await assert.rejects(readSjFiles([new File([new Uint8Array([0x47, 0x49, 0x46, 0x38])], 'animasi.gif')], recorder([]).ocr, () => undefined), { message: NOT_READABLE })
})

test('beberapa file digabung per halaman sesuai urutan file', async () => {
  const { ocr } = recorder(['halaman foto'])
  const reading = await readSjFiles([chromePdf(), new File([jpegHeader], 'hal2.jpg')], ocr, () => undefined)
  assert.equal(reading.method, 'ocr')
  assert.equal(reading.pages, 3)
  assert.ok(reading.text.endsWith('halaman foto'))
})

test('galat pembacaan yang dikenal diteruskan, galat teknis menjadi pesan umum', () => {
  for (const message of [PDF_LOCKED, NOT_READABLE, PDF_EMPTY, OCR_FAILED]) assert.equal(readProblem(new Error(message)), message)
  assert.equal(readProblem(new Error('invalid zlib data')), READ_FAILED)
  assert.equal(readProblem('network'), READ_FAILED)
})

const textLayerScan = (text: string) =>
  buildPdf([
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>' },
    { id: 4, dict: '<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /Filter /DCTDecode >>', stream: jpegHeader },
    { id: 5, dict: '<< /Type /Font /Subtype /Type1 >>' },
    { id: 6, dict: '<< >>', stream: new Uint8Array(Buffer.from(`BT /F1 10 Tf 0 0 Td (${text}) Tj ET`, 'latin1')) },
  ])

test('PDF scan dengan lapisan teks tanpa judul surat jalan dibaca ulang dengan OCR dari gambarnya', async () => {
  const { calls, ocr } = recorder(['SURAT JALAN hasil OCR'])
  const reading = await readSjFiles([new File([textLayerScan('Dipindai dengan aplikasi pemindai dokumen')], 'scan.pdf')], ocr, () => undefined)
  assert.deepEqual(reading, { text: 'SURAT JALAN hasil OCR', pages: 1, method: 'ocr' })
  assert.equal(calls.length, 1)
})

test('PDF berteks bukan surat jalan dengan gambar besar tetap memakai teksnya bila OCR juga tanpa judul', async () => {
  const { ocr } = recorder(['logo'])
  const reading = await readSjFiles([new File([textLayerScan('INVOICE nomor faktur pembelian barang')], 'faktur.pdf')], ocr, () => undefined)
  assert.equal(reading.method, 'pdf')
  assert.ok(reading.text.includes('INVOICE nomor faktur'))
})
