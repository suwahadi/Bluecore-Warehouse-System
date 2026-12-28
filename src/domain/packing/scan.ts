import { cartonBarcodeKey, poBarcodeText, withoutAimPrefix } from '@/domain/po/barcode'
import { serialOf } from '@/domain/po/cartons'

export type ScanInput = { kind: 'carton-barcode'; barcode: string } | { kind: 'carton-code'; code: string } | { kind: 'product'; ean13: string } | { kind: 'po'; text: string } | { kind: 'other'; text: string }

export type ManualEntry = { kind: 'carton-barcode'; barcode: string } | { kind: 'carton-code'; code: string } | { kind: 'po'; number: string }

export const dashedCartonCode = (text: string): string | null => {
  const match = text.toUpperCase().replace(/[\s-]/g, '').match(/^([A-Z]{4})(\d{2})(\d{4})(\d{3})([1-9]\d?)?$/)
  return match ? match.slice(1).filter(Boolean).join('-') : null
}

const looksLikePo = (text: string): boolean => /^\d{1,4}$/.test(text) || /^PO/i.test(text)

export const classifyScan = (raw: string): ScanInput => {
  const text = withoutAimPrefix(raw)
  const barcode = cartonBarcodeKey(text)
  if (barcode) return { kind: 'carton-barcode', barcode }
  if (/^(\d{8}|\d{13})$/.test(text)) return { kind: 'product', ean13: text }
  const code = dashedCartonCode(text)
  if (code) return { kind: 'carton-code', code }
  return looksLikePo(text) ? { kind: 'po', text } : { kind: 'other', text }
}

export const parseManualEntry = (text: string): ManualEntry | { error: string } => {
  const typed = withoutAimPrefix(text)
  if (!typed) return { error: 'Ketik nomor PO.' }
  const barcode = cartonBarcodeKey(typed)
  if (barcode) return { kind: 'carton-barcode', barcode }
  if (/^\d{5,}$/.test(typed)) return { error: 'Ini bukan barcode NOMER PO di label kardus.' }
  const code = dashedCartonCode(typed)
  return code ? { kind: 'carton-code', code } : { kind: 'po', number: typed }
}

export const matchTypedPo = <T extends { number: string }>(typed: string, orders: T[]): { order: T } | { error: string } => {
  const text = typed.trim()
  const exact = orders.filter(order => poBarcodeText(order.number) === poBarcodeText(text))
  const candidates = exact.length > 0 ? exact : /^\d{1,4}$/.test(text) ? orders.filter(order => serialOf(order.number) === Number(text)) : []
  const [only] = candidates
  if (candidates.length === 1 && only) return { order: only }
  if (candidates.length > 1) return { error: `Ada ${candidates.length} PO bernomor ${text}. Ketik nomor PO lengkap.` }
  return { error: `PO ${text} tidak ditemukan atau labelnya belum disiapkan admin.` }
}
