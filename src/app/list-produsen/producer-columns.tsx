import Link from 'next/link'
import { ArrowRight, Pencil } from 'lucide-react'
import type { SheetColumn } from '@/components/workspace/data-sheet'
import { accountsLabel } from '@/domain/producer/directory'
import type { ProducerRow } from '@/server/services/producer-list-service'

export const producerSearchText = (row: ProducerRow): string => `${row.name} ${row.code}`

const contactCell = (row: ProducerRow) =>
  row.address || row.phone ? (
    <>
      {row.address || '—'}
      <small>{row.phone || 'Telp belum diisi'}</small>
    </>
  ) : (
    <span className="ds-hint">Belum diisi</span>
  )

const active = (row: ProducerRow): boolean => row.status === 'active'

export const producerColumns = (onEdit: (row: ProducerRow) => void): SheetColumn<ProducerRow>[] => [
  { key: 'name', label: 'Produsen', width: 220, sortValue: row => row.name.toLowerCase(), cell: row => <strong>{row.name}</strong> },
  { key: 'code', label: 'Kode PO', width: 104, sortValue: row => row.code, cell: row => <code>{row.code}</code> },
  { key: 'manufacturerNo', label: 'Kode BN (M)', width: 112, numeric: true, sortValue: row => row.manufacturerNo ?? 0, cell: row => (row.manufacturerNo === null ? '—' : row.manufacturerNo) },
  { key: 'poCount', label: 'PO', width: 80, numeric: true, sortValue: row => row.poCount, cell: row => row.poCount },
  { key: 'accounts', label: 'Akun aktif', width: 136, sortValue: row => row.activeAdmins + row.activeStaff, cell: row => accountsLabel(row.activeAdmins, row.activeStaff) },
  { key: 'contact', label: 'Alamat · Telp (surat jalan)', width: 260, sortValue: row => `${row.address ?? ''} ${row.phone ?? ''}`.trim().toLowerCase(), cell: contactCell },
  {
    key: 'status',
    label: 'Status',
    width: 120,
    sortValue: row => (active(row) ? 0 : 1),
    cell: row => <span className={`resi-status ${active(row) ? 'tone-done' : 'tone-attention'}`}>{active(row) ? 'Aktif' : 'Nonaktif'}</span>,
  },
  {
    key: 'openPo',
    label: 'PO',
    width: 148,
    cell: row =>
      active(row) ? (
        <Link className="ds-manage" href={`/po?produsen=${row.id}`}>
          Lihat PO
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      ) : (
        '—'
      ),
  },
  {
    key: 'admin',
    label: 'Akun Admin',
    width: 180,
    cell: row =>
      active(row) ? (
        <Link className="ds-manage" href={`/management?tambah=admin&produsen=${row.id}`}>
          {row.activeAdmins > 0 ? 'Tambah Admin' : 'Buat akun Admin'}
        </Link>
      ) : (
        '—'
      ),
  },
  {
    key: 'edit',
    label: 'Ubah',
    width: 120,
    cell: row => (
      <button type="button" className="ds-manage" aria-label={`Ubah ${row.name}`} onClick={() => onEdit(row)}>
        <Pencil size={15} aria-hidden="true" />
        Ubah
      </button>
    ),
  },
]
