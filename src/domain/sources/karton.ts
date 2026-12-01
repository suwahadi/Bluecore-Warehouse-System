import { cellInteger, cellText, tooLong } from './cells'
import { findHeader, type ParseResult, type Workbook } from './types'

export type CartonBox = 'Kardus L' | 'Kardus XL'

export type CartonRow = {
  package: string
  size: string
  perBox: number
  box: CartonBox
  status: string
  users: string[]
  layout: string
  layer: string
  partition: string
}

const REQUIRED = [/isi per (karton|dus|kardus)/i, /ukuran/i, /kemasan/i, /kardus|karton acuan/i]

const cartonBox = (text: string): CartonBox | null => {
  if (/\bXL\b/i.test(text)) return 'Kardus XL'
  if (/\bL\b/i.test(text) && !/\d\s*L\b/i.test(text)) return 'Kardus L'
  return null
}

export const parseKarton03b = (workbook: Workbook): ParseResult<{ rows: CartonRow[] }> => {
  const ordered = [...workbook.sheets.filter(sheet => /03B/i.test(sheet.name)), ...workbook.sheets.filter(sheet => !/03B/i.test(sheet.name))]
  const sheet = ordered.find(candidate => findHeader(candidate, REQUIRED))
  const header = sheet && findHeader(sheet, REQUIRED)
  if (!sheet || !header) return { content: { rows: [] }, problems: ['Tabel 03B tidak ditemukan. Butuh kolom Jenis kemasan, Ukuran, Isi per karton, dan Kardus.'], warnings: [] }
  const column = {
    package: header.col(/jenis kemasan|^kemasan/i),
    size: header.col(/ukuran/i),
    perBox: header.col(/isi per (karton|dus|kardus)/i),
    box: header.col(/^tipe kardus|^kardus dipakai|^kardus$|kardus acuan|^ukuran kardus/i),
    status: header.col(/^status/i),
    users: header.col(/produk yang memakai/i),
    layout: header.col(/susunan/i),
    layer: header.col(/layer/i),
    partition: header.col(/partisi/i),
  }
  if (column.package < 0 || column.box < 0) return { content: { rows: [] }, problems: ['Kolom Jenis kemasan atau Kardus tidak ditemukan.'], warnings: [] }
  const rows: CartonRow[] = []
  const problems: string[] = []

  for (let index = header.row + 1; index < sheet.rows.length; index++) {
    const row = sheet.rows[index] ?? []
    const text = (key: keyof typeof column) => {
      const value = column[key] < 0 ? '' : cellText(row[column[key]] ?? null)
      return value === '-' ? '' : value
    }
    const pack = text('package')
    const size = text('size')
    const perBoxCell = column.perBox < 0 ? null : (row[column.perBox] ?? null)
    const perBox = cellInteger(perBoxCell)
    if (!pack || !size || (perBox === null && typeof perBoxCell !== 'number')) continue
    const box = cartonBox(text('box'))
    if (!box || perBox === null || perBox < 1) {
      problems.push(`${sheet.name} baris ${index + 1}: ${pack} ${size} harus memakai Kardus L atau XL dengan isi bilangan bulat.`)
      continue
    }
    const overflow = tooLong(`${sheet.name} baris ${index + 1}`, [
      ['jenis kemasan', pack, 200],
      ['ukuran', size, 100],
      ['status', text('status'), 100],
      ['susunan', text('layout'), 255],
      ['layer', text('layer'), 255],
      ['partisi', text('partition'), 255],
    ])
    if (overflow) {
      problems.push(overflow)
      continue
    }
    rows.push({
      package: pack,
      size,
      perBox,
      box,
      status: text('status'),
      users: text('users').split(/,|\n/).map(name => name.trim()).filter(Boolean),
      layout: text('layout'),
      layer: text('layer'),
      partition: text('partition'),
    })
  }
  if (rows.length === 0) problems.push('Tidak ada baris standar kardus yang terbaca.')
  return { content: { rows }, problems, warnings: [] }
}
