export type Cell = string | number | null

const DAY_MS = 86_400_000
const EXCEL_EPOCH = Date.UTC(1899, 11, 30)

export const cellText = (cell: Cell): string => (cell === null ? '' : String(cell).trim())

export const cellInteger = (cell: Cell): number | null => {
  if (cell === null) return null
  if (typeof cell === 'number') return Number.isSafeInteger(cell) ? cell : null
  const text = cell.trim()
  if (/^\d+$/.test(text)) return Number(text)
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) return Number(text.replace(/\./g, ''))
  if (/^\d+\.0+$/.test(text)) return Number(text.slice(0, text.indexOf('.')))
  return null
}

export type WeightCell = { kind: 'kosong' } | { kind: 'berat'; grams: number } | { kind: 'di-luar'; text: string }

const MIN_CARTON_GRAMS = 50
const MAX_CARTON_GRAMS = 60000
const GRAM_CELL_LIMIT = 200

const gramsFromText = (text: string): number => {
  if (/\d\s*(g|gr|gram)\b/i.test(text) && !/kg/i.test(text)) return Number(text.replace(/\D/g, ''))
  const kept = text.replace(/[^\d.,]/g, '')
  const kg = kept.includes(',') ? Number(kept.replace(/\./g, '').replace(',', '.')) : Number(kept)
  return kg * 1000
}

export const cellWeight = (cell: Cell): WeightCell => {
  const text = cell === null ? '' : String(cell).trim()
  if (text === '' || text === '-') return { kind: 'kosong' }
  const raw = typeof cell === 'number' ? (cell > GRAM_CELL_LIMIT ? cell : cell * 1000) : gramsFromText(text)
  if (!Number.isFinite(raw) || raw <= 0) return { kind: 'kosong' }
  const grams = Math.round(raw)
  return grams >= MIN_CARTON_GRAMS && grams <= MAX_CARTON_GRAMS ? { kind: 'berat', grams } : { kind: 'di-luar', text }
}

const isoDate = (year: number, month: number, day: number): string | null => {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString().slice(0, 10)
}

const fromSerial = (serial: number): string | null =>
  serial >= 20000 && serial <= 80000 ? new Date(EXCEL_EPOCH + Math.floor(serial) * DAY_MS).toISOString().slice(0, 10) : null

export const cellDate = (cell: Cell): string | null => {
  if (cell === null) return ''
  if (typeof cell === 'number') return fromSerial(cell)
  const text = cell.trim()
  if (text === '' || text === '-') return ''
  if (/^\d+(\.\d+)?$/.test(text)) return fromSerial(Number(text))
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return isoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  const local = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (local) return isoDate(Number(local[3]), Number(local[2]), Number(local[1]))
  return null
}

export const normalizeName = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, '')

export const normalizeSize = (text: string): string => {
  const match = text.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*(liter|ml|kg|gr|l|g)\b/)
  if (!match) return normalizeName(text)
  const amount = Number((match[1] ?? '').replace(',', '.'))
  const unit = match[2] ?? ''
  if (unit === 'l' || unit === 'liter') return `${amount * 1000}ml`
  if (unit === 'kg') return `${amount * 1000}gr`
  return `${amount}${unit === 'g' ? 'gr' : unit}`
}

const checkDigit = (twelve: string): string => {
  let sum = 0
  for (let index = 0; index < 12; index++) sum += Number(twelve[index]) * (index % 2 === 0 ? 1 : 3)
  return String((10 - (sum % 10)) % 10)
}

export const ean13From = (raw: string): string | null => {
  const digits = raw.replace(/\D/g, '')
  if (digits.length === 12) return digits + checkDigit(digits)
  if (digits.length === 13 && checkDigit(digits.slice(0, 12)) === digits[12]) return digits
  return null
}

export const tooLong = (line: string, fields: Array<[label: string, value: string, max: number]>): string | null => {
  const field = fields.find(([, value, max]) => value.length > max)
  return field ? `${line}: ${field[0]} lebih dari ${field[2]} karakter.` : null
}
