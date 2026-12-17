import { evidenceKind } from '@/domain/shipping/evidence'
import { dropArchiveCopy, SJ_TITLE } from '@/domain/shipping/sj-text'
import type { GlyphReference } from './glyph-shapes'
import { PDF_LOCKED, PDF_NOT_PDF, readPdf, type PdfText } from './pdf-text'

export type OcrRun = (images: Blob[], onProgress: (percent: number) => void) => Promise<string[]>

export type PdfRender = (pdf: Uint8Array) => Promise<Blob[]>

export type GlyphLoad = () => Promise<GlyphReference>

export type SjReaders = { ocr: OcrRun; render: PdfRender; glyphs: GlyphLoad }

export type SjReadMethod = 'pdf' | 'ocr'

export type SjReading = { text: string; pages: number; method: SjReadMethod }

export const NOT_READABLE = 'Bukan surat jalan: hanya PDF atau foto (PNG/JPG) yang bisa dibaca.'

export const PDF_EMPTY = 'PDF tidak berisi teks maupun gambar yang bisa dibaca. Upload PDF digital atau foto surat jalan.'

export const OCR_FAILED = 'Pembaca foto (OCR) gagal dimuat. Muat ulang halaman lalu coba lagi, atau upload PDF digital dari sistem.'

export const READ_FAILED = 'File tidak bisa dibaca. Upload PDF digital dari sistem, atau foto yang jelas dengan cahaya cukup.'

export const READER_FAILED = 'Pembaca surat jalan gagal dimuat karena koneksi terputus. File Anda belum diperiksa. Cek internet, muat ulang halaman, lalu pilih file itu lagi.'

const LOAD_PROBLEMS: readonly string[] = [READER_FAILED, OCR_FAILED]

const KNOWN_PROBLEMS: readonly string[] = [NOT_READABLE, PDF_EMPTY, PDF_NOT_PDF, PDF_LOCKED, ...LOAD_PROBLEMS]

export const isLoadProblem = (message: string): boolean => LOAD_PROBLEMS.includes(message)

export const readProblem = (error: unknown): string => (error instanceof Error && KNOWN_PROBLEMS.includes(error.message) ? error.message : READ_FAILED)

const MIN_PDF_LETTERS = 25

type Piece = { kind: 'text'; pages: string[] } | { kind: 'scan'; images: Blob[] } | { kind: 'either'; pages: string[]; images: Blob[] }

const letters = (text: string): number => (text.match(/[A-Za-z]/g) ?? []).length

const pagesOf = (pdf: PdfText): string[] => pdf.text.split('\f').slice(0, pdf.pages)

const drawnText = async (bytes: Uint8Array, glyphs: GlyphLoad): Promise<PdfText> => {
  const reference = await glyphs().catch(() => {
    throw new Error(READER_FAILED)
  })
  return readPdf(bytes, reference)
}

const pieceOf = async (file: Blob, readers: SjReaders): Promise<Piece> => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = evidenceKind(bytes)
  if (!kind) throw new Error(NOT_READABLE)
  if (kind !== 'pdf') return { kind: 'scan', images: [file] }
  const plain = readPdf(bytes)
  if (SJ_TITLE.test(plain.text)) return { kind: 'text', pages: pagesOf(plain) }
  const drawn = plain.drawnFonts ? await drawnText(bytes, readers.glyphs) : null
  if (drawn && SJ_TITLE.test(drawn.text)) return { kind: 'text', pages: pagesOf(drawn) }
  const pdf = drawn ?? plain
  const images = await readers.render(bytes)
  if (images.length === 0) throw new Error(PDF_EMPTY)
  return letters(pdf.text) < MIN_PDF_LETTERS ? { kind: 'scan', images } : { kind: 'either', pages: pagesOf(pdf), images }
}

export const readSjFiles = async (files: readonly Blob[], readers: SjReaders, onProgress: (percent: number) => void): Promise<SjReading> => {
  const pieces: Piece[] = []
  for (const file of files) pieces.push(await pieceOf(file, readers))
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
