import type { CartonBox } from './boxes'
import { cellInteger, cellText, cellWeight, normalizeName, normalizeSize, tooLong } from './cells'
import { findHeader, type ParseResult, type Workbook } from './types'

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
  weightGrams?: number | null
}

export type KartonContent = { rows: CartonRow[]; weightColumn?: boolean }

export const WEIGHT_COLUMN_MISSING = 'Kolom Gross (kg) tidak ditemukan di berkas; nilai lama dipakai.'

export const RESTORED_WITHOUT_WEIGHT = 'Versi ini belum punya kolom Gross (kg); berat dari versi aktif dipakai.'

const PACKED_SIZES: Record<string, string> = { 'FB 10gr': '25ml' }

export const packedSize = (code: string, size: string): string => PACKED_SIZES[`${code} ${normalizeSize(size)}`] ?? normalizeSize(size)

const WEIGHT_COLUMNS = [/^berat kardus/i, /^gross\b/i]

export const cartonRowKey = (row: { package: string; size: string }): string => `${normalizeName(row.package)} ${normalizeName(row.size)}`

export const carryCartonWeights = (next: KartonContent, previous: KartonContent | null): KartonContent => {
  if (next.weightColumn === true) return next
  const weights = new Map((previous?.rows ?? []).map(row => [cartonRowKey(row), row.weightGrams ?? null]))
  return { rows: next.rows.map(row => ({ ...row, weightGrams: weights.get(cartonRowKey(row)) ?? null })), weightColumn: false }
}

const REQUIRED = [/isi per (karton|dus|kardus)/i, /ukuran/i, /kemasan/i, /kardus|karton acuan/i]

const cartonBox = (text: string): CartonBox | null => {
  if (/\bXL\b/i.test(text)) return 'Kardus XL'
  if (/\bL\b/i.test(text) && !/\d\s*L\b/i.test(text)) return 'Kardus L'
  return null
}

export const parseKarton03b = (workbook: Workbook): ParseResult<{ rows: CartonRow[]; weightColumn: boolean }> => {
  const ordered = [...workbook.sheets.filter(sheet => /03B/i.test(sheet.name)), ...workbook.sheets.filter(sheet => !/03B/i.test(sheet.name))]
  const sheet = ordered.find(candidate => findHeader(candidate, REQUIRED))
  const header = sheet && findHeader(sheet, REQUIRED)
  if (!sheet || !header) return { content: { rows: [], weightColumn: false }, problems: ['Tabel 03B tidak ditemukan. Butuh kolom Jenis kemasan, Ukuran, Isi per karton, dan Kardus.'], warnings: [] }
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
  if (column.package < 0 || column.box < 0) return { content: { rows: [], weightColumn: false }, problems: ['Kolom Jenis kemasan atau Kardus tidak ditemukan.'], warnings: [] }
  const weightColumn = WEIGHT_COLUMNS.map(pattern => header.col(pattern)).find(index => index >= 0) ?? -1
  const weightTitle = weightColumn < 0 ? '' : cellText(sheet.rows[header.row]?.[weightColumn] ?? null)
  const rows: CartonRow[] = []
  const problems: string[] = []
  const warnings: string[] = []
  let missingWeights = 0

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
    const weight = weightColumn < 0 ? null : cellWeight(row[weightColumn] ?? null)
    if (weight?.kind === 'di-luar') warnings.push(`${sheet.name} baris ${index + 1}: berat ${weight.text} di luar 0,05–60 kg, dianggap kosong.`)
    const weightGrams = weight?.kind === 'berat' ? weight.grams : null
    if (weight && weightGrams === null) missingWeights++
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
      weightGrams,
    })
  }
  if (rows.length === 0) problems.push('Tidak ada baris standar kardus yang terbaca.')
  if (weightColumn < 0) warnings.push(WEIGHT_COLUMN_MISSING)
  else if (missingWeights > 0) warnings.push(`${missingWeights} baris belum punya ${weightTitle}: sel berat di label dibiarkan kosong (kg) untuk ditulis tangan.`)
  return { content: { rows, weightColumn: weightColumn >= 0 }, problems, warnings }
}
