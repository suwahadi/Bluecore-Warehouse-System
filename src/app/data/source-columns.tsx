import { ExternalLink } from 'lucide-react'
import type { SheetColumn } from '@/components/workspace/data-sheet'
import { formatDateTime } from '@/lib/format'
import { sourceRowInfo, sourceRowStatus, type SourceRow } from './source-rows'

const ORIGIN_LABEL = { impor: 'Impor file', aplikasi: 'Dibuat di aplikasi', pulihkan: 'Pulihan versi' } as const

const activeOf = (row: SourceRow) => (row.kind === 'table' ? row.summary.active : null)

const documentLink = (row: SourceRow): string => (row.kind === 'document' ? row.document.link : '')

export const sourceColumns = (onManage: (row: SourceRow) => void): SheetColumn<SourceRow>[] => [
  {
    key: 'name',
    label: 'Sumber data',
    width: 232,
    sortValue: row => sourceRowInfo(row).name,
    cell: row => (
      <>
        <strong>{sourceRowInfo(row).name}</strong>
        <small>{sourceRowInfo(row).file}</small>
      </>
    ),
  },
  { key: 'use', label: 'Dipakai untuk', width: 184, sortValue: row => sourceRowInfo(row).use, cell: row => sourceRowInfo(row).use },
  {
    key: 'link',
    label: 'Dokumen',
    width: 136,
    sortValue: row => (documentLink(row) ? 1 : 0),
    cell: row =>
      documentLink(row) ? (
        <a className="ds-open" href={documentLink(row)} target="_blank" rel="noreferrer" aria-label={`Lihat dokumen ${sourceRowInfo(row).name}`}>
          Lihat dokumen
          <ExternalLink size={15} aria-hidden="true" />
        </a>
      ) : (
        '—'
      ),
  },
  {
    key: 'version',
    label: 'Versi dipakai',
    width: 136,
    sortValue: row => activeOf(row)?.n ?? 0,
    cell: row => {
      const active = activeOf(row)
      return active ? (
        <>
          <strong>Versi {active.n}</strong>
          <small>{ORIGIN_LABEL[active.origin]}</small>
        </>
      ) : (
        '—'
      )
    },
  },
  {
    key: 'changed',
    label: 'Terakhir diubah',
    width: 144,
    sortValue: row => {
      const active = activeOf(row)
      return active ? new Date(active.createdAt).getTime() : 0
    },
    cell: row => {
      const active = activeOf(row)
      return active ? (
        <>
          {formatDateTime(active.createdAt)}
          <small>{active.createdBy}</small>
        </>
      ) : (
        '—'
      )
    },
  },
  {
    key: 'status',
    label: 'Status',
    width: 136,
    sortValue: row => sourceRowStatus(row).rank,
    cell: row => (
      <span className="resi-cell">
        <span className={`resi-status ${sourceRowStatus(row).tone}`}>{sourceRowStatus(row).label}</span>
      </span>
    ),
  },
  {
    key: 'action',
    label: 'Aksi',
    width: 104,
    cell: row => (
      <button type="button" className="ds-manage" aria-label={`Kelola ${sourceRowInfo(row).name}`} onClick={() => onManage(row)}>
        Kelola
      </button>
    ),
  },
]
