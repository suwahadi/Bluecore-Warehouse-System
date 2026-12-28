import Link from 'next/link'
import { Video } from 'lucide-react'
import type { SheetColumn } from '@/components/workspace/data-sheet'
import { spacedCartonBarcode } from '@/domain/po/barcode'
import { cartonIssueText } from '@/domain/po/number'
import { cartonTone } from '@/domain/po/status'
import type { Role } from '@/domain/roles'
import { formatDay } from '@/lib/format'
import type { CartonListRow } from '@/server/services/carton-list-service'
import { PackingCell } from '../po/carton-table'

const jakartaDay = (iso: string): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso))

const producerColumn: SheetColumn<CartonListRow> = { key: 'producer', label: 'Produsen', width: 150, sortValue: row => row.producer, cell: row => row.producer }

const CARTON_COLUMN: SheetColumn<CartonListRow> = {
  key: 'carton',
  label: 'Kardus',
  width: 270,
  sortValue: row => `${row.number} ${String(row.issue).padStart(3, '0')} ${String(row.index).padStart(3, '0')}`,
  cell: row => (
    <>
      {row.number} · <b>{`Kardus ${row.index}/${row.total}`}</b>
      <small className="ob-code" title={`ID internal ${row.code}`}>{`Kode kardus ${row.barcode ? spacedCartonBarcode(row.barcode) : row.code}`}</small>
      {cartonIssueText(row) && <small>{cartonIssueText(row)}</small>}
    </>
  ),
}

const DETAIL_COLUMNS: SheetColumn<CartonListRow>[] = [
  {
    key: 'product',
    label: 'Produk',
    width: 140,
    sortValue: row => `${row.product} ${row.variant}`,
    cell: row => (
      <>
        {row.product}
        <small>{row.variant}</small>
      </>
    ),
  },
  { key: 'qty', label: 'Isi', width: 70, numeric: true, sortValue: row => row.qty, cell: row => row.qty },
  { key: 'bn', label: 'BN', width: 150, sortValue: row => row.bn ?? '', cell: row => <code>{row.bn}</code> },
  { key: 'packing', label: 'Packing', width: 190, sortValue: row => row.packing?.at ?? '', cell: row => <PackingCell packing={row.packing} /> },
  {
    key: 'status',
    label: 'Status',
    width: 190,
    sortValue: row => row.status,
    cell: row => (
      <>
        <span className={`resi-status tone-${cartonTone(row.status)}`}>{row.status}</span>
        {row.shipment && <small>{row.shipment}</small>}
        {row.rejected && <small>{`Di-reject ${formatDay(jakartaDay(row.rejected.at))}: ${row.rejected.reason}`}</small>}
      </>
    ),
  },
  {
    key: 'action',
    label: 'Aksi',
    width: 90,
    cell: row =>
      row.recorded && (
        <Link className="carton-video" href={`/videos?resi=${encodeURIComponent(row.code)}`} aria-label={`Rekaman ${row.number} kardus ${row.index}`} title="Lihat rekaman">
          <Video size={18} aria-hidden="true" />
        </Link>
      ),
  },
]

export const columnsFor = (role: Role): SheetColumn<CartonListRow>[] => [CARTON_COLUMN, ...(role === 'superadmin' ? [producerColumn] : []), ...DETAIL_COLUMNS]
