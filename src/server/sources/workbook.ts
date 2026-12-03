import { inflateRawSync } from 'node:zlib'
import { strFromU8 } from 'fflate'
import { AppError } from '@/domain/errors'
import type { Cell } from '@/domain/sources/cells'
import type { Workbook } from '@/domain/sources/types'
import { uploadSizeProblem } from '@/domain/sources/upload'

const MAX_UNZIPPED_BYTES = 300 * 1024 * 1024
const MAX_ROWS = 20_000
const MAX_COLUMNS = 200

const unreadable = () => new AppError('VALIDATION_FAILED', { message: 'File tidak bisa dibaca. Pastikan file Excel tidak rusak.' })

const END_OF_DIRECTORY = 0x06054b50
const DIRECTORY_ENTRY = 0x02014b50
const LOCAL_ENTRY = 0x04034b50

type ZipEntry = { name: string; method: number; compressedSize: number; size: number; dataStart: number }

const zipEntries = (bytes: Uint8Array): ZipEntry[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 22 - 65535) && end < 0; offset--) if (view.getUint32(offset, true) === END_OF_DIRECTORY) end = offset
  if (end < 0) throw unreadable()
  const entries: ZipEntry[] = []
  let offset = view.getUint32(end + 16, true)
  for (let index = view.getUint16(end + 10, true); index > 0; index--) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== DIRECTORY_ENTRY) throw unreadable()
    const nameLength = view.getUint16(offset + 28, true)
    const local = view.getUint32(offset + 42, true)
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL_ENTRY) throw unreadable()
    entries.push({
      name: strFromU8(bytes.subarray(offset + 46, offset + 46 + nameLength)),
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      size: view.getUint32(offset + 24, true),
      dataStart: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
    })
    offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true)
  }
  return entries
}

const openEntry = (bytes: Uint8Array, entry: ZipEntry): Uint8Array => {
  const data = bytes.subarray(entry.dataStart, entry.dataStart + entry.compressedSize)
  if (data.length !== entry.compressedSize || (entry.method !== 0 && entry.method !== 8)) throw unreadable()
  const content = entry.method === 0 ? data : inflateRawSync(data, { maxOutputLength: Math.max(entry.size, 1) })
  if (content.length !== entry.size) throw unreadable()
  return content
}

const zipReader = (bytes: Uint8Array): ((name: string) => string | undefined) => {
  const entries = new Map(zipEntries(bytes).map(entry => [entry.name, entry]))
  let total = 0
  return name => {
    const entry = entries.get(name)
    if (!entry) return undefined
    total += entry.size
    if (total > MAX_UNZIPPED_BYTES) throw new AppError('VALIDATION_FAILED', { message: 'Isi file terlalu besar setelah dibuka.' })
    return strFromU8(openEntry(bytes, entry))
  }
}

const decodeXml = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

const attribute = (tag: string, name: string): string | undefined => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]

const textRuns = (xml: string): string =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(match => decodeXml(match[1] ?? '')).join('')

const columnIndex = (ref: string): number => [...ref.replace(/\d+$/, '')].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1

const readCell = (tag: string, inner: string, shared: string[]): Cell => {
  const type = attribute(tag, 't')
  const value = inner.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1]
  if (type === 's') return value === undefined ? null : (shared[Number(value)] ?? null)
  if (type === 'inlineStr') return textRuns(inner)
  if (type === 'e' || value === undefined) return null
  if (type === 'str' || type === 'b') return decodeXml(value)
  const number = Number(value)
  return Number.isFinite(number) ? number : decodeXml(value)
}

const readSheet = (xml: string, shared: string[]): Cell[][] => {
  const rows: Cell[][] = []
  for (const row of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attribute(row[1] ?? '', 'r') ?? rows.length + 1)
    if (rowNumber > MAX_ROWS) break
    const cells: Cell[] = []
    for (const cell of (row[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attribute(cell[1] ?? '', 'r')
      const index = ref ? columnIndex(ref) : cells.length
      if (index >= MAX_COLUMNS) continue
      const value = readCell(cell[1] ?? '', cell[2] ?? '', shared)
      if (value === null || value === '') continue
      while (cells.length < index) cells.push(null)
      cells[index] = value
    }
    while (rows.length < rowNumber - 1) rows.push([])
    rows[rowNumber - 1] = cells
  }
  return rows
}

const partPath = (target: string): string => {
  const path = target.replace(/^\//, '').replace(/^\.\//, '')
  return path.startsWith('xl/') ? path : `xl/${path}`
}

const readXlsx = (bytes: Uint8Array): Workbook => {
  const read = zipReader(bytes)
  const workbook = read('xl/workbook.xml')
  const relationsXml = read('xl/_rels/workbook.xml.rels')
  if (!workbook || !relationsXml) throw unreadable()
  const relations = [...relationsXml.matchAll(/<Relationship\b[^>]*>/g)].map(match => ({
    id: attribute(match[0], 'Id') ?? '',
    type: attribute(match[0], 'Type') ?? '',
    path: partPath(attribute(match[0], 'Target') ?? ''),
  }))
  const sharedPath = relations.find(relation => relation.type.endsWith('/sharedStrings'))?.path ?? 'xl/sharedStrings.xml'
  const shared = [...(read(sharedPath) ?? '').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map(match => textRuns(match[1] ?? ''))
  const pathById = new Map(relations.map(relation => [relation.id, relation.path]))
  const sheets = [...workbook.matchAll(/<sheet\b[^>]*>/g)].map(match => {
    const path = pathById.get(attribute(match[0], 'r:id') ?? '')
    const xml = path ? read(path) : undefined
    return { name: decodeXml(attribute(match[0], 'name') ?? ''), rows: xml ? readSheet(xml, shared) : [] }
  })
  return { sheets }
}

const csvDelimiter = (firstLine: string): string => ((firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ';' : ',')

const readCsv = (name: string, bytes: Uint8Array): Workbook => {
  const content = new TextDecoder().decode(bytes).replace(/^﻿/, '')
  const delimiter = csvDelimiter(content.split(/\r?\n/, 1)[0] ?? '')
  const rows: Cell[][] = []
  let row: Cell[] = []
  let field = ''
  let quoted = false
  const endField = () => {
    row.push(field === '' ? null : field)
    field = ''
  }
  const endRow = () => {
    endField()
    if (rows.length < MAX_ROWS) rows.push(row.slice(0, MAX_COLUMNS))
    row = []
  }
  for (let index = 0; index < content.length; index++) {
    const char = content[index]
    if (quoted) {
      if (char === '"' && content[index + 1] === '"') {
        field += '"'
        index++
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === delimiter) endField()
    else if (char === '\n') endRow()
    else if (char !== '\r') field += char
  }
  if (field !== '' || row.length > 0) endRow()
  return { sheets: [{ name: name.replace(/\.csv$/i, ''), rows }] }
}

export const readWorkbook = (fileName: string, bytes: Uint8Array): Workbook => {
  const extension = fileName.toLowerCase().match(/\.(xlsx|xlsm|csv)$/)?.[1]
  if (!extension) throw new AppError('VALIDATION_FAILED', { message: 'Pakai file .xlsx, .xlsm, atau .csv.' })
  const sizeProblem = uploadSizeProblem(bytes.byteLength)
  if (sizeProblem) throw new AppError('VALIDATION_FAILED', { message: sizeProblem })
  try {
    return extension === 'csv' ? readCsv(fileName, bytes) : readXlsx(bytes)
  } catch (error) {
    if (error instanceof AppError) throw error
    throw unreadable()
  }
}
