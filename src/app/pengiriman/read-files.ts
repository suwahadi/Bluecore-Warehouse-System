import { evidenceKind } from '@/domain/shipping/evidence'
import { dropArchiveCopy, SJ_TITLE } from '@/domain/shipping/sj-text'
import { PDF_LOCKED, PDF_NOT_PDF, readPdf } from './pdf-text'

export type OcrRun = (images: Blob[], onProgress: (percent: number) => void) => Promise<string[]>

export type PdfRender = (pdf: Uint8Array) => Promise<Blob[]>

export type SjReaders = { ocr: OcrRun; render: PdfRender }

export type SjReadMethod = 'pdf' | 'ocr'

export type SjReading = { text: string; pages: number; method: SjReadMethod }

export const NOT_READABLE = 'Bukan surat jalan: hanya PDF atau foto (PNG/JPG) yang bisa dibaca.'

export const PDF_EMPTY = 'PDF tidak berisi teks maupun gambar yang bisa dibaca. Upload PDF digital atau foto surat jalan.'

export const OCR_FAILED = 'Pembaca foto (OCR) gagal dimuat. Muat ulang halaman lalu coba lagi, atau upload PDF digital dari sistem.'

export const READ_FAILED = 'File tidak bisa dibaca. Upload PDF digital dari sistem, atau foto yang jelas dengan cahaya cukup.'

const KNOWN_PROBLEMS: readonly string[] = [NOT_READABLE, PDF_EMPTY, PDF_NOT_PDF, PDF_LOCKED, OCR_FAILED]

export const readProblem = (error: unknown): string => (error instanceof Error && KNOWN_PROBLEMS.includes(error.message) ? error.message : READ_FAILED)

const MIN_PDF_LETTERS = 25

type Piece = { kind: 'text'; pages: string[] } | { kind: 'scan'; images: Blob[] } | { kind: 'either'; pages: string[]; images: Blob[] }

const letters = (text: string): number => (text.match(/[A-Za-z]/g) ?? []).length

const pieceOf = async (file: Blob, render: PdfRender): Promise<Piece> => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = evidenceKind(bytes)
  if (!kind) throw new Error(NOT_READABLE)
  if (kind !== 'pdf') return { kind: 'scan', images: [file] }
  const pdf = readPdf(bytes)
  const pages = pdf.text.split('\f').slice(0, pdf.pages)
  if (SJ_TITLE.test(pdf.text)) return { kind: 'text', pages }
  const images = await render(bytes)
  if (images.length === 0) throw new Error(PDF_EMPTY)
  return letters(pdf.text) < MIN_PDF_LETTERS ? { kind: 'scan', images } : { kind: 'either', pages, images }
}

export const readSjFiles = async (files: readonly Blob[], readers: SjReaders, onProgress: (percent: number) => void): Promise<SjReading> => {
  const pieces: Piece[] = []
  for (const file of files) pieces.push(await pieceOf(file, readers.render))
  const images = pieces.flatMap(piece => (piece.kind === 'text' ? [] : piece.images))
  const recognized = images.length > 0 ? await readers.ocr(images, onProgress) : []
  let next = 0
  const results = pieces.map(piece => {
    if (piece.kind === 'text') return { pages: piece.pages, ocr: false }
    const read = piece.images.map(() => recognized[next++] ?? '')
    if (piece.kind === 'either' && !SJ_TITLE.test(read.join('\n'))) return { pages: piece.pages, ocr: false }
    return { pages: read, ocr: true }
  })
  const pages = results.flatMap(result => result.pages)
  return { text: dropArchiveCopy(pages.join('\f')), pages: pages.length, method: results.some(result => result.ocr) ? 'ocr' : 'pdf' }
}
