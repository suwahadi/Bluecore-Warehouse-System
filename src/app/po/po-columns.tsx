import type { SheetColumn } from '@/components/workspace/data-sheet'
import { IssueTag } from '@/components/workspace/issue-tag'
import { statusTone } from '@/domain/po/status'
import type { Role } from '@/domain/roles'
import { formatDay } from '@/lib/format'
import type { PoListItem } from '@/server/services/po-service'

const count = (value: number): string => value.toLocaleString('id-ID')

export const poColumns = (role: Role, onOpen: (id: string) => void): SheetColumn<PoListItem>[] => {
  const all: SheetColumn<PoListItem>[] = [
    {
      key: 'status',
      label: 'Status',
      width: 232,
      sortValue: item => item.status,
      cell: item => (
        <span className="resi-cell">
          <span className={`resi-status tone-${statusTone(item.status)}`}>{item.status}</span>
          {item.notes.length > 0 && <small>{item.notes.join('; ')}</small>}
        </span>
      ),
    },
    { key: 'no', label: 'No', width: 64, numeric: true, sortValue: item => item.no, cell: item => item.no },
    {
      key: 'number',
      label: 'No. PO',
      width: 220,
      sortValue: item => item.number,
      cell: item => (
        <>
          <button type="button" className="po-open" onClick={() => onOpen(item.id)}>
            {item.number}
          </button>
          <IssueTag issue={item.issue} />
          {item.reprintOk && <small className="po-tag-reprint">Pengajuan diterima</small>}
          {item.origin === 'aplikasi' && <small>Dibuat di aplikasi</small>}
        </>
      ),
    },
    { key: 'producer', label: 'Produsen', width: 160, sortValue: item => item.producer.name, cell: item => item.producer.name },
    { key: 'planned', label: 'Rencana terbit', width: 136, sortValue: item => item.planned, cell: item => formatDay(item.planned) },
    { key: 'issued', label: 'Tanggal terbit', width: 136, sortValue: item => item.issued, cell: item => formatDay(item.issued) },
    {
      key: 'deadline',
      label: 'Deadline kirim',
      width: 144,
      sortValue: item => item.deadline,
      cellClass: item => (item.late ? 'is-late-cell' : undefined),
      cell: item => (
        <>
          {formatDay(item.deadline)}
          {item.late && <small>Lewat deadline</small>}
        </>
      ),
    },
    { key: 'product', label: 'Produk', width: 168, sortValue: item => item.product, cell: item => item.product },
    { key: 'variant', label: 'Varian', width: 96, sortValue: item => item.variant, cell: item => item.variant },
    { key: 'code', label: 'Kode produk', width: 120, sortValue: item => item.code ?? '—', cell: item => (item.code ? <code>{item.code}</code> : '—') },
    { key: 'sku', label: 'Kode SKU', width: 112, sortValue: item => item.sku || '—', cell: item => item.sku || '—' },
    { key: 'ean13', label: 'EAN-13', width: 144, sortValue: item => item.ean13 ?? '', cell: item => (item.ean13 ? <code>{item.ean13}</code> : '—') },
    { key: 'qty', label: 'Qty (pcs)', width: 104, numeric: true, sortValue: item => item.qty, cell: item => count(item.qty) },
    {
      key: 'perBox',
      label: 'Isi per kardus',
      width: 128,
      numeric: true,
      sortValue: item => item.perBox ?? 0,
      cell: item =>
        item.perBox ? (
          <>
            {count(item.perBox)}
            <small>{item.box}</small>
          </>
        ) : (
          '—'
        ),
    },
    {
      key: 'cartons',
      label: 'Total kardus',
      width: 120,
      numeric: true,
      sortValue: item => item.cartons.total,
      cell: item =>
        item.cartons.total ? (
          <>
            {count(item.cartons.total)}
            {item.cartons.rest > 0 && <small>1 tidak penuh ({count(item.cartons.rest)} pcs)</small>}
          </>
        ) : (
          '—'
        ),
    },
    { key: 'packed', label: 'Kardus selesai', width: 128, numeric: true, sortValue: item => item.cartonsDone, cell: item => count(item.cartonsDone) },
    { key: 'left', label: 'Sisa kardus', width: 112, numeric: true, sortValue: item => item.cartonsLeft, cell: item => (item.cartons.total ? count(item.cartonsLeft) : '—') },
  ]
  return all.filter(column => role === 'superadmin' || column.key !== 'producer')
}
