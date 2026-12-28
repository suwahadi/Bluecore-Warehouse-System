import { cellText, ean13From, tooLong } from './cells'
import { findHeader, type ParseResult, type Sheet, type Workbook } from './types'

export type SourceProduct = { ean13: string; name: string; size: string; code: string | null; producerName: string }

const NAME = /^nama produ(k|ct)$/i
const SIZE = /^size$|^ukuran$/i
const BARCODE = /^kode barcode$|^barcode$|ean/i
const ARCHIVED_TAB = /^\s*arsip/i
const PREFERRED_TABS = [/^\s*barcode\s*$/i, /all barcode/i]
const UNFINISHED_CODE = /cek/i

const pickSheet = (workbook: Workbook): { sheet: Sheet; header: NonNullable<ReturnType<typeof findHeader>> } | null => {
  const sheets = workbook.sheets.filter(sheet => !ARCHIVED_TAB.test(sheet.name))
  for (const sheet of [...PREFERRED_TABS.flatMap(pattern => sheets.filter(item => pattern.test(item.name))), ...sheets]) {
    const header = findHeader(sheet, [NAME, SIZE, BARCODE])
    if (header) return { sheet, header }
  }
  return null
}

export const parseEan13 = (workbook: Workbook): ParseResult<{ products: SourceProduct[] }> => {
  const found = pickSheet(workbook)
  if (!found) return { content: { products: [] }, problems: ['Tabel EAN-13 tidak ditemukan. Butuh kolom Nama Product, Size, dan Kode Barcode.'], warnings: [] }
  const { sheet, header } = found
  const column = { name: header.col(NAME), size: header.col(SIZE), barcode: header.col(BARCODE), code: header.col(/^kode ppp$/i), producer: header.col(/^manufacture(r)?$/i) }
  const products: SourceProduct[] = []
  const problems: string[] = []
  const warnings: string[] = []
  const byEan = new Map<string, SourceProduct>()

  for (let index = header.row + 1; index < sheet.rows.length; index++) {
    const row = sheet.rows[index] ?? []
    const text = (key: keyof typeof column) => (column[key] < 0 ? '' : cellText(row[column[key]] ?? null).replace(/\s+/g, ' '))
    const name = text('name')
    const raw = text('barcode')
    const line = `${sheet.name} baris ${index + 1}`
    if (!name && !raw) continue
    if (!raw) {
      warnings.push(`${line}: ${[name, text('size')].filter(Boolean).join(' ')} belum punya kode barcode, dilewati.`)
      continue
    }
    if (!name) {
      problems.push(`${line}: nama produk kosong untuk kode ${raw}.`)
      continue
    }
    if (UNFINISHED_CODE.test(raw)) {
      warnings.push(`${line}: ${[name, text('size')].filter(Boolean).join(' ')} berkode "${raw}", dilewati sampai barcode-nya diisi.`)
      continue
    }
    const overflow = tooLong(line, [
      ['nama produk', name, 200],
      ['ukuran', text('size'), 100],
      ['manufacture', text('producer'), 100],
    ])
    if (overflow) {
      problems.push(overflow)
      continue
    }
    const code = text('code').toUpperCase()
    if (code && !/^[A-Z]{2,6}$/.test(code)) {
      problems.push(`${line}: Kode PPP ${code} harus 2–6 huruf.`)
      continue
    }
    const ean13 = ean13From(raw)
    if (!ean13) {
      problems.push(`${line}: kode ${raw} bukan EAN-13 yang sah.`)
      continue
    }
    const product: SourceProduct = { ean13, name, size: text('size'), code: code || null, producerName: text('producer') }
    const existing = byEan.get(ean13)
    if (existing) {
      if (existing.name !== product.name || existing.size !== product.size) problems.push(`${ean13} dipakai dua produk: ${existing.name} ${existing.size} dan ${product.name} ${product.size}.`)
      continue
    }
    byEan.set(ean13, product)
    products.push(product)
  }
  return { content: { products }, problems, warnings }
}
