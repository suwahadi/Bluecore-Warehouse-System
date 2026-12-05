import type { SheetColumn } from '@/components/workspace/data-sheet'
import { STOCK_STATUSES, stockTone, type StockRow } from '@/domain/producer/stock'
import { formatCount, formatDeliveryTime } from '@/lib/format'

const count = (key: string, label: string, width: number, value: (row: StockRow) => number): SheetColumn<StockRow> => ({ key, label, width, numeric: true, sortValue: value, cell: row => formatCount(value(row)) })

export const stockColumns: SheetColumn<StockRow>[] = [
  { key: 'producer', label: 'Produsen', width: 160, sortValue: row => row.producer.toLowerCase(), cell: row => row.producer },
  {
    key: 'product',
    label: 'Produk',
    width: 240,
    sortValue: row => `${row.product} ${row.variant}`.toLowerCase(),
    cell: row => (
      <>
        <strong>{row.product}</strong>
        <small>{row.variant}</small>
      </>
    ),
  },
  { key: 'ean13', label: 'EAN-13', width: 140, sortValue: row => row.ean13 ?? '', cell: row => (row.ean13 ? <code>{row.ean13}</code> : '—') },
  count('poCount', 'PO', 80, row => row.poCount),
  count('ordered', 'Dipesan', 120, row => row.ordered),
  count('packed', 'Dipacking', 120, row => row.packed),
  count('shipped', 'Terkirim', 120, row => row.shipped),
  { key: 'status', label: 'Status', width: 160, sortValue: row => STOCK_STATUSES.indexOf(row.status), cell: row => <span className={`resi-status tone-${stockTone(row.status)}`}>{row.status}</span> },
  {
    key: 'lastPacked',
    label: 'Terakhir dipacking',
    width: 180,
    sortValue: row => row.lastPacked ?? '',
    cell: row => (row.lastPacked ? formatDeliveryTime(row.lastPacked) : <span className="ds-hint">Belum ada</span>),
  },
]
