import type { CartonStatusKey } from '../packing/next-carton'
import { cartonTotals, pcsInCarton } from '../po/cartons'

export type StockCarton = { index: number; status: CartonStatusKey; closedAt: string | null }

export type StockPo = { producerId: string; producer: string; product: string; variant: string; ean13: string | null; qty: number; perBox: number | null; cartons: StockCarton[] }

export const STOCK_STATUSES = ['Belum dipacking', 'Proses packing', 'Selesai packing', 'Terkirim'] as const

export type StockStatus = (typeof STOCK_STATUSES)[number]

export type StockRow = {
  key: string
  producerId: string
  producer: string
  product: string
  variant: string
  ean13: string | null
  poCount: number
  ordered: number
  packed: number
  shipped: number
  status: StockStatus
  lastPacked: string | null
}

export const stockStatusOf = (ordered: number, packed: number, shipped: number): StockStatus => {
  if (packed === 0 && shipped === 0) return 'Belum dipacking'
  if (shipped >= ordered) return 'Terkirim'
  if (packed >= ordered) return 'Selesai packing'
  return 'Proses packing'
}

export const stockTone = (status: StockStatus): 'done' | 'ready' => (status === 'Terkirim' || status === 'Selesai packing' ? 'done' : 'ready')

const keyOf = (po: StockPo): string => `${po.producerId}:${po.ean13 ?? `${po.product}|${po.variant}`}`

const isPacked = (status: CartonStatusKey): boolean => status === 'selesai' || status === 'terkirim'

const later = (current: string | null, next: string | null): string | null => (next !== null && (current === null || next > current) ? next : current)

export const stockRowsOf = (pos: readonly StockPo[]): StockRow[] => {
  const rows = new Map<string, StockRow>()
  for (const po of pos) {
    const key = keyOf(po)
    const row = rows.get(key) ?? { key, producerId: po.producerId, producer: po.producer, product: po.product, variant: po.variant, ean13: po.ean13, poCount: 0, ordered: 0, packed: 0, shipped: 0, status: 'Belum dipacking', lastPacked: null }
    row.poCount += 1
    row.ordered += po.qty
    for (const carton of po.cartons) {
      if (!isPacked(carton.status)) continue
      const pcs = Math.max(0, pcsInCarton(po.qty, po.perBox ?? 1, carton.index))
      row.packed += pcs
      if (carton.status === 'terkirim') row.shipped += pcs
      row.lastPacked = later(row.lastPacked, carton.closedAt)
    }
    rows.set(key, row)
  }
  return [...rows.values()]
    .map(row => ({ ...row, status: stockStatusOf(row.ordered, row.packed, row.shipped) }))
    .sort((a, b) => a.producer.localeCompare(b.producer, 'id') || a.product.localeCompare(b.product, 'id') || a.variant.localeCompare(b.variant, 'id'))
}

export type StockSummary = { products: number; ordered: number; cartonsDone: number; cartonsTotal: number; cartonsShipped: number; lastPacked: string | null }

export const stockSummaryOf = (pos: readonly StockPo[]): StockSummary => {
  const summary: StockSummary = { products: stockRowsOf(pos).length, ordered: 0, cartonsDone: 0, cartonsTotal: 0, cartonsShipped: 0, lastPacked: null }
  for (const po of pos) {
    summary.ordered += po.qty
    summary.cartonsTotal += po.perBox ? cartonTotals(po.qty, po.perBox).total : 0
    for (const carton of po.cartons) {
      if (!isPacked(carton.status)) continue
      summary.cartonsDone += 1
      if (carton.status === 'terkirim') summary.cartonsShipped += 1
      summary.lastPacked = later(summary.lastPacked, carton.closedAt)
    }
  }
  return summary
}
