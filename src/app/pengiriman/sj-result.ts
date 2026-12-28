import type { ShipmentDetail, ShipmentRow } from '@/domain/shipping/shipment'
import { judgeSjDocument, listMatch, matchPo, matchSjCartons, type SjCheck, type SjMatch, type SjTarget } from '@/domain/shipping/sj-match'
import type { SjDocument } from '@/domain/shipping/sj-text'
import type { SjReading } from './read-files'

export type SjResult = {
  files: File[]
  reading: SjReading | null
  number: string
  detail: ShipmentDetail | null
  checks: SjCheck[]
  problems: string[]
  match: SjMatch | null
  note: string
}

export type SjUpdateState = 'ok' | 'rejected' | 'withdrawn' | 'rows' | 'file'

export type SjReadingProof = { method: SjReading['method']; pages: number; number: string }

const REJECTED_FILE = 'File yang diupload bukan surat jalan yang valid. Upload surat jalan yang benar dulu.'

const rejectedNote = (reading: SjReading): string => (reading.method === 'ocr' ? `Dibaca dengan OCR (${reading.pages} halaman).` : `${reading.pages} halaman PDF dibaca.`)

const readNote = (reading: SjReading, pos: number, cartons: number): string =>
  `${reading.method === 'ocr' ? 'Dibaca dengan OCR' : 'Teks PDF dibaca'} · ${reading.pages} halaman · ${pos} PO · ${cartons} kardus.`

export const rejectedResult = (files: File[], message: string): SjResult => ({ files, reading: null, number: '', detail: null, checks: [], problems: [message], match: null, note: '' })

export const fileResult = (input: { files: File[]; reading: SjReading; doc: SjDocument; target: SjTarget; detail: ShipmentDetail | null; ownCode: string }): SjResult => {
  const { files, reading, doc, target, detail } = input
  const judged = judgeSjDocument(doc, { ocr: reading.method === 'ocr', ownCode: input.ownCode, problem: target.problem, detail })
  const match = detail && judged.problems.length === 0 ? matchSjCartons(detail, doc) : null
  const problems = [...judged.problems, ...(match?.problems ?? [])]
  const base = { files, reading, number: target.number, detail, checks: judged.checks }
  if (!detail || !match || problems.length > 0) return { ...base, problems, match: null, note: rejectedNote(reading) }
  const pos = doc.poNumbers.filter(po => matchPo(po, detail.pos)).length
  const cartons = match.pos.reduce((total, po) => total + po.rows.length, 0)
  return { ...base, problems: [], match, note: readNote(reading, pos, cartons) }
}

export const lookupResult = (previous: SjResult | null, row: ShipmentRow, detail: ShipmentDetail): SjResult => ({
  files: previous?.files ?? [],
  reading: previous?.reading ?? null,
  number: row.number,
  detail,
  checks: previous?.checks ?? [],
  problems: [],
  match: listMatch(detail),
  note: `Memakai daftar kardus surat jalan ${row.number}.`,
})

export const updateState = (result: SjResult): SjUpdateState => {
  if (!result.match || result.problems.length > 0) return 'rejected'
  if (result.match.allWithdrawn) return 'withdrawn'
  if (!result.match.ok) return 'rows'
  if (!result.reading || result.files.length === 0) return 'file'
  return 'ok'
}

export const readingProof = (result: SjResult): SjReadingProof | null =>
  result.reading && updateState(result) === 'ok' ? { method: result.reading.method, pages: result.reading.pages, number: result.number } : null

export const lookupTarget = (rows: readonly ShipmentRow[], value: string, previous: SjResult | null): { row: ShipmentRow } | { error: string } => {
  const number = value.trim().toUpperCase()
  if (!number) return { error: 'Isi nomor surat jalan.' }
  if (previous && previous.files.length > 0 && updateState(previous) === 'rejected') return { error: REJECTED_FILE }
  const row = rows.find(item => item.number === number)
  if (!row) return { error: `Surat jalan ${number} tidak ditemukan.` }
  if (row.status === 'batal') return { error: 'Surat jalan ini sudah dibatalkan. Gunakan nomor baru.' }
  if (row.status === 'terkirim') return { error: `Surat jalan ${row.number} sudah divalidasi (Terkirim).` }
  if (previous?.reading && previous.number && previous.number !== row.number) return { error: `Nomor ini beda dengan nomor di file (${previous.number}).` }
  return { row }
}
