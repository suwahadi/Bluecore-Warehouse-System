import type { Cell } from './cells'

export type Sheet = { name: string; rows: Cell[][] }
export type Workbook = { sheets: Sheet[] }

export type ParseResult<T> = { content: T; problems: string[]; warnings: string[] }

export type ProducerRef = { id: string; code: string; name: string }

export type SourceOrder = {
  producerId: string
  no: number
  number: string
  planned: string
  issued: string
  deadline: string
  product: string
  variant: string
  sku: string
  qty: number
  fileBox: { perBox: number | null; box: string }
}

export type StoredOrder = SourceOrder & { origin: 'file' | 'aplikasi'; ean13?: string | null }

export type HeaderMatch = { row: number; col: (pattern: RegExp) => number }

export const findHeader = (sheet: Sheet, required: RegExp[], scanRows = 400): HeaderMatch | null => {
  const limit = Math.min(scanRows, sheet.rows.length)
  for (let row = 0; row < limit; row++) {
    const labels = (sheet.rows[row] ?? []).map(cell => (cell === null ? '' : String(cell).replace(/\s+/g, ' ').trim()))
    if (required.every(pattern => labels.some(label => pattern.test(label)))) return { row, col: pattern => labels.findIndex(label => pattern.test(label)) }
  }
  return null
}
