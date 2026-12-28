import type { SheetColumn } from '@/components/workspace/data-sheet'
import { IssueTag } from '@/components/workspace/issue-tag'
import { issueName } from '@/domain/po/number'
import type { Role } from '@/domain/roles'
import { formatDateTime, formatDay } from '@/lib/format'
import type { StoredPo } from '@/server/services/stored-po-service'

const count = (value: number): string => value.toLocaleString('id-ID')

const statusText = (row: StoredPo): string => (row.kind === 'reject' ? `Reject · ${issueName(row.issue)}` : 'Selesai')

export const storedColumns = (role: Role, onOpen: (id: string) => void): SheetColumn<StoredPo>[] => {
  const all: SheetColumn<StoredPo>[] = [
    {
      key: 'status',
      label: 'Status',
      width: 208,
      sortValue: statusText,
      cell: row => (
        <span className="resi-cell">
          <span className={`resi-status tone-${row.kind === 'reject' ? 'attention' : 'done'}`}>{statusText(row)}</span>
        </span>
      ),
    },
    {
      key: 'number',
      label: 'No. PO',
      width: 220,
      sortValue: row => row.number,
      cell: row => (
        <>
          <button type="button" className="po-open" onClick={() => onOpen(row.id)}>
            {row.number}
          </button>
          {row.kind === 'selesai' && <IssueTag issue={row.issue} />}
        </>
      ),
    },
    { key: 'producer', label: 'Produsen', width: 160, sortValue: row => row.producer.name, cell: row => row.producer.name },
    { key: 'product', label: 'Produk', width: 168, sortValue: row => row.product, cell: row => row.product },
    { key: 'variant', label: 'Varian', width: 96, sortValue: row => row.variant, cell: row => row.variant },
    { key: 'qty', label: 'Qty', width: 96, numeric: true, sortValue: row => row.qty, cell: row => count(row.qty) },
    { key: 'total', label: 'Total kardus', width: 112, numeric: true, sortValue: row => row.total, cell: row => count(row.total) },
    { key: 'issued', label: 'Tanggal terbit', width: 136, sortValue: row => row.issued, cell: row => formatDay(row.issued) },
    { key: 'deadline', label: 'Deadline', width: 136, sortValue: row => row.deadline, cell: row => formatDay(row.deadline) },
    { key: 'closed', label: 'Tanggal selesai atau reject', width: 184, sortValue: row => row.closedAt, cell: row => formatDateTime(row.closedAt) },
    { key: 'shipments', label: 'Nomor surat jalan', width: 240, sortValue: row => row.shipments.join(', '), cell: row => row.shipments.join(', ') || '—' },
  ]
  return all.filter(column => role === 'superadmin' || column.key !== 'producer')
}
