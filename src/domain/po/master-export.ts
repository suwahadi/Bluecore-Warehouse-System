import type { CartonStatusKey } from '../packing/next-carton'
import type { StoredOrder } from '../sources/types'
import type { XlsxCell, XlsxSheet } from '../sources/xlsx-file'
import type { ShownStatus } from './status'

export const EXPORT_HEADERS = [
  'Status',
  'No',
  'No. PO',
  'Produsen',
  'Tanggal rencana',
  'Tanggal terbit',
  'Deadline kirim',
  'Produk',
  'Varian',
  'Kode SKU',
  'EAN-13 (PO)',
  'Kode produk',
  'EAN-13',
  'Qty (pcs)',
  'Isi per kardus',
  'Kardus yang dipakai',
  'Total kardus',
  'Label batch dicetak',
  'Label kardus dicetak',
  'Selesai packing',
  'Siap jalan',
  'Terkirim',
  'Sumber',
] as const

export const EXPORT_WIDTHS = [14, 6, 26, 24, 14, 14, 14, 22, 12, 12, 16, 12, 16, 10, 12, 16, 12, 16, 18, 14, 12, 12, 14]

export type ExportCarton = { printed: boolean; status: CartonStatusKey; onShipment: boolean }

export type ExportPo = {
  status: ShownStatus
  producer: string
  order: Pick<StoredOrder, 'no' | 'number' | 'planned' | 'issued' | 'deadline' | 'product' | 'variant' | 'sku' | 'qty' | 'ean13'>
  code: string | null
  ean13: string | null
  perBox: number | null
  box: string | null
  total: number
  batchPrinted: boolean
  cartons: ExportCarton[]
  origin: StoredOrder['origin']
}

const dateCell = (date: string): XlsxCell => (date ? { date } : null)

const textCell = (text: string | null | undefined): XlsxCell => text || null

export const exportRow = (po: ExportPo): XlsxCell[] => {
  const { order } = po
  const progress = (matches: (carton: ExportCarton) => boolean): string => `${po.cartons.filter(matches).length}/${po.total}`
  const shipped = (carton: ExportCarton): boolean => carton.status === 'terkirim'
  const packed = (carton: ExportCarton): boolean => carton.status === 'selesai' || shipped(carton)
  return [
    po.status,
    order.no,
    order.number,
    po.producer,
    dateCell(order.planned),
    dateCell(order.issued),
    dateCell(order.deadline),
    order.product,
    textCell(order.variant),
    textCell(order.sku),
    textCell(order.ean13),
    po.code,
    po.ean13,
    order.qty,
    po.perBox,
    po.box,
    po.total,
    po.batchPrinted ? 'ya' : 'tidak',
    progress(carton => carton.printed),
    progress(packed),
    progress(carton => shipped(carton) || (packed(carton) && carton.onShipment)),
    progress(shipped),
    po.origin === 'aplikasi' ? 'Buat PO' : 'Master PO',
  ]
}

export const exportSheets = (rows: ExportPo[]): XlsxSheet[] =>
  [...Map.groupBy(rows, row => row.producer)].map(([name, own]) => ({ name, widths: EXPORT_WIDTHS, rows: [[...EXPORT_HEADERS], ...own.map(exportRow)] }))

export const exportFileName = (now: Date): string => {
  const [date, time] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'short' }).format(now).split(' ')
  return `Master PO - ${date} ${time?.replace(':', '.')}.xlsx`
}
