export type SenderContact = { name: string | null; address: string | null; phone: string | null }

export type Recipient = { name: string; contact: string; address: string; phone: string }

export type SheetRow = { poNumber: string; product: string; variant: string; count: number; cartons: string }

export type ShipmentSheet = {
  number: string
  printedAt: string
  batch: string | null
  note: string | null
  sender: { name: string; address: string; phone: string }
  recipient: Recipient
  rows: SheetRow[]
}

export type SheetPage = { page: number; pages: number; first: boolean; last: boolean; rows: Array<{ no: number; row: SheetRow | null }> }

export const SHEET_COPIES = ['Asli – Penerima', 'Arsip – Pengirim'] as const

const ROWS_PER_PAGE = 12
const MIN_LAST_PAGE_ROWS = 6

const sheetDateFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' })

const filled = (value: string | null | undefined): value is string => (value ?? '').trim() !== ''

export const rangesText = (indexes: readonly number[]): string => {
  const runs: Array<[number, number]> = []
  for (const index of [...new Set(indexes)].sort((a, b) => a - b)) {
    const last = runs.at(-1)
    if (last && index === last[1] + 1) last[1] = index
    else runs.push([index, index])
  }
  return runs.map(([from, to]) => (from === to ? String(from) : `${from}–${to}`)).join(', ')
}

export const cartonRanges = (indexes: readonly number[], total: number): string => `${rangesText(indexes)}/${total}`

export const sheetPages = (rows: readonly SheetRow[]): SheetPage[] => {
  const pages = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE))
  return Array.from({ length: pages }, (_, position) => {
    const start = position * ROWS_PER_PAGE
    const slice = rows.slice(start, start + ROWS_PER_PAGE)
    const last = position === pages - 1
    const size = last ? Math.max(slice.length, MIN_LAST_PAGE_ROWS) : slice.length
    return { page: position + 1, pages, first: position === 0, last, rows: Array.from({ length: size }, (_, offset) => ({ no: start + offset + 1, row: slice[offset] ?? null })) }
  })
}

export const senderName = (contact: SenderContact, labelName: string | null, producerName: string): string => {
  if (filled(contact.name)) return contact.name.trim()
  if (filled(labelName)) return labelName.trim()
  return producerName.toUpperCase()
}

export const senderReady = (contact: SenderContact): boolean => filled(contact.address) && filled(contact.phone)

export const recipientReady = (recipient: Recipient | null): boolean => recipient !== null && filled(recipient.name) && filled(recipient.address)

export const batchCell = (sheet: ShipmentSheet): string => {
  if (sheet.batch) return sheet.batch
  if (sheet.rows.length <= 3) return sheet.rows.map(row => row.poNumber).join(', ')
  return `Lihat tabel (${sheet.rows.length} PO)`
}

export const sheetDate = (iso: string): string => sheetDateFormat.format(new Date(iso))
