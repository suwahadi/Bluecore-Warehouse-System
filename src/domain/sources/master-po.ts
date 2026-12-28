import { cellDate, cellInteger, cellText, normalizeName, tooLong, type Cell } from './cells'
import { numberKeyOf } from '../po/number'
import { findHeader, type ParseResult, type ProducerRef, type SourceOrder, type Workbook } from './types'

const NUMBER = /^no\.?\s*(purchase order|po)\b/i
const PRODUCT = /^(nama )?produk$/i
const QTY = /^qty/i

const RAW_MATERIAL_NAMES = ['maggotoil', 'magotoil', 'liquidmaggot', 'liquidmagot']

export const isRawMaterial = (name: string): boolean => RAW_MATERIAL_NAMES.includes(normalizeName(name))

const DATE_LABEL = { planned: 'rencana', issued: 'terbit', deadline: 'deadline' } as const

const OPTIONAL_COLUMNS = [
  ['sku', 'Kode SKU'],
  ['planned', 'Tanggal rencana'],
  ['issued', 'Tanggal terbit'],
  ['deadline', 'Deadline kirim'],
  ['variant', 'Varian'],
] as const

export type TabReport = { read: Array<{ name: string; orders: number }>; skipped: string[] }

export type MasterPoParse = ParseResult<{ orders: SourceOrder[] }> & { tabs: TabReport; missingColumns: string[] }

const words = (text: string): string[] => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

export const producerForTab = (tabName: string, producers: ProducerRef[]): ProducerRef | null => {
  const tabWords = new Set(words(tabName).filter(word => word.length >= 3 && word !== 'po'))
  const matches = producers.filter(producer => {
    const leadingName = words(producer.name).find(word => word.length >= 3)
    return tabWords.has(producer.code.toLowerCase()) || (leadingName !== undefined && tabWords.has(leadingName))
  })
  return matches.length === 1 ? (matches[0] ?? null) : null
}

const producerInNumber = (number: string, producers: ProducerRef[]): ProducerRef | null => {
  const tokens = new Set(number.toUpperCase().split(/[/\s]+/))
  return producers.find(producer => tokens.has(producer.code.toUpperCase())) ?? null
}

export const parseMasterPo = (workbook: Workbook, producers: ProducerRef[]): MasterPoParse => {
  const orders: SourceOrder[] = []
  const problems: string[] = []
  const warnings: string[] = ['Kolom harga tidak dibaca dan tidak disimpan.']
  const seen = new Set<string>()
  const tabs: TabReport = { read: [], skipped: [] }
  const missingColumns: string[] = []
  let rawMaterials = 0
  let foundTab = false

  for (const sheet of workbook.sheets) {
    const header = findHeader(sheet, [NUMBER, PRODUCT, QTY])
    if (!header) {
      tabs.skipped.push(sheet.name)
      continue
    }
    foundTab = true
    const column = {
      no: header.col(/^no\.?$/i),
      number: header.col(NUMBER),
      planned: header.col(/rencana/i),
      issued: header.col(/^tanggal\b(?!.*(inbound|deadline)).*(terbit|actual|aktual)/i),
      deadline: header.col(/inbound|deadline/i),
      product: header.col(PRODUCT),
      variant: header.col(/^varian|^ukuran(?!\s*(karton|kardus|dus))/i),
      sku: header.col(/sku|kode produk|ean/i),
      qty: header.col(QTY),
      perBox: header.col(/^isi per (karton|kardus|dus)/i),
      box: header.col(/^ukuran (karton|kardus|dus)/i),
    }
    for (const [key, label] of OPTIONAL_COLUMNS) {
      const message = `Kolom ${label} tidak ditemukan di berkas; nilai lama dipakai.`
      if (column[key] >= 0 || missingColumns.includes(message)) continue
      missingColumns.push(message)
      warnings.push(message)
    }
    const tabProducer = producerForTab(sheet.name, producers)
    const before = orders.length

    for (let index = header.row + 1; index < sheet.rows.length; index++) {
      const row = sheet.rows[index] ?? []
      const at = (key: keyof typeof column): Cell => (column[key] < 0 ? null : (row[column[key]] ?? null))
      const line = `${sheet.name} baris ${index + 1}`
      const product = cellText(at('product'))
      const qtyText = cellText(at('qty'))
      const number = cellText(at('number'))
      if (!number && !product && !qtyText) continue
      if (!number) {
        if (cellText(at('no'))) problems.push(`${line}: nomor PO kosong.`)
        else warnings.push(`${line} dilewati: tanpa nomor PO (baris total).`)
        continue
      }
      if (isRawMaterial(product)) {
        rawMaterials++
        continue
      }
      if (!product || !qtyText) {
        problems.push(`${line}: ${product ? 'qty' : 'produk'} kosong.`)
        continue
      }
      const overflow = tooLong(line, [
        ['nomor PO', number, 100],
        ['produk', product, 200],
        ['varian', cellText(at('variant')), 100],
        ['kode SKU', cellText(at('sku')), 100],
        ['ukuran kardus', cellText(at('box')), 100],
      ])
      if (overflow) {
        problems.push(overflow)
        continue
      }
      const numberProducer = producerInNumber(number, producers)
      if (tabProducer && numberProducer && numberProducer.id !== tabProducer.id) {
        problems.push(`${line}: kode produsen di ${number} tidak sama dengan nama tab.`)
        continue
      }
      const producer = tabProducer ?? numberProducer
      if (!producer) {
        problems.push(`${line}: produsen tidak dikenal.`)
        continue
      }
      const qty = cellInteger(at('qty'))
      if (qty === null || qty < 1) {
        problems.push(`${line}: qty harus bilangan bulat.`)
        continue
      }
      const dates = { planned: '', issued: '', deadline: '' }
      for (const key of ['planned', 'issued', 'deadline'] as const) {
        const value = cellDate(at(key))
        if (value === null) warnings.push(`${line}: tanggal ${DATE_LABEL[key]} tidak terbaca dan tidak dipakai.`)
        dates[key] = value ?? ''
      }
      const key = numberKeyOf({ producerId: producer.id, number })
      if (seen.has(key)) {
        problems.push(`${line}: nomor ${number} ganda untuk produsen yang sama.`)
        continue
      }
      seen.add(key)
      orders.push({
        producerId: producer.id,
        no: cellInteger(at('no')) ?? orders.length - before + 1,
        number,
        ...dates,
        product,
        variant: cellText(at('variant')),
        sku: cellText(at('sku')),
        qty,
        fileBox: { perBox: cellInteger(at('perBox')), box: cellText(at('box')) },
      })
    }
    tabs.read.push({ name: sheet.name, orders: orders.length - before })
    if (orders.length === before) warnings.push(`Tab ${sheet.name} belum berisi PO.`)
  }

  if (rawMaterials > 0) warnings.push(`${rawMaterials} PO bahan baku tidak dimasukkan.`)
  if (!foundTab) problems.push('Tidak ada tab PO. Butuh kolom No. Purchase Order, Produk, dan Qty.')
  else if (orders.length === 0) problems.push('Tidak ada baris PO yang terbaca.')
  return { content: { orders }, problems, warnings, tabs, missingColumns }
}
