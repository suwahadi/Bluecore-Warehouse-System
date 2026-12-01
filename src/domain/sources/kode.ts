import { cellInteger, cellText } from './cells'
import { findHeader, type ParseResult, type Workbook } from './types'

export type ProductCode = { code: string; name: string }
export type Manufacturer = { m: number; name: string }

const CODE = /^kode ppp$/i
const CODE_NAME = /^nama produk$/i
const M = /^kode m$/i
const MANUFACTURER = /^manufacturer$/i

export const parseKode = (workbook: Workbook): ParseResult<{ codes: ProductCode[]; manufacturers: Manufacturer[] }> => {
  const codes: ProductCode[] = []
  const manufacturers: Manufacturer[] = []
  const problems: string[] = []
  let codeTab = false
  let manufacturerTab = false

  for (const sheet of workbook.sheets) {
    const codeHeader = findHeader(sheet, [CODE, CODE_NAME])
    const manufacturerHeader = codeHeader ? null : findHeader(sheet, [M, MANUFACTURER])
    if (codeHeader) {
      codeTab = true
      const [codeColumn, nameColumn] = [codeHeader.col(CODE), codeHeader.col(CODE_NAME)]
      for (const row of sheet.rows.slice(codeHeader.row + 1)) {
        const code = cellText(row?.[codeColumn] ?? null).toUpperCase()
        const name = cellText(row?.[nameColumn] ?? null)
        if (!code || !name) continue
        if (!/^[A-Z]{2,6}$/.test(code)) problems.push(`Kode produk ${code} harus 2–6 huruf.`)
        else if (codes.some(item => item.code === code)) problems.push(`Kode produk ${code} ganda.`)
        else if (name.length > 200) problems.push(`Kode produk ${code}: nama lebih dari 200 karakter.`)
        else codes.push({ code, name })
      }
    } else if (manufacturerHeader) {
      manufacturerTab = true
      const [mColumn, nameColumn] = [manufacturerHeader.col(M), manufacturerHeader.col(MANUFACTURER)]
      for (const row of sheet.rows.slice(manufacturerHeader.row + 1)) {
        const raw = row?.[mColumn] ?? null
        const name = cellText(row?.[nameColumn] ?? null)
        if (!cellText(raw) || !name) continue
        const m = cellInteger(raw)
        if (m === null || m < 1) problems.push(`Kode manufacturer ${cellText(raw)} tidak valid.`)
        else if (manufacturers.some(item => item.m === m)) problems.push(`Kode manufacturer ${m} ganda.`)
        else if (name.length > 200) problems.push(`Kode manufacturer ${m}: nama lebih dari 200 karakter.`)
        else manufacturers.push({ m, name })
      }
    }
  }
  if (!codeTab) problems.push('Tab Kode Produk tidak ditemukan (kolom Kode PPP dan Nama produk).')
  if (!manufacturerTab) problems.push('Tab Kode Manufacturer tidak ditemukan (kolom Kode M dan Manufacturer).')
  return { content: { codes, manufacturers }, problems, warnings: [] }
}
