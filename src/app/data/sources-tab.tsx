'use client'

import { Cable } from 'lucide-react'
import { DataSheet, type SheetColumn } from '@/components/workspace/data-sheet'
import type { SourceKind } from '@/domain/sources/versions'
import { formatDateTime } from '@/lib/format'
import type { SourceSummary } from '@/server/services/data-source-service'

const ORIGIN_LABEL = { impor: 'Impor file', aplikasi: 'Dibuat di aplikasi', pulihkan: 'Pulihan versi' } as const

const statusOf = (source: SourceSummary) => (source.active ? { label: 'Dipakai sistem', tone: 'tone-done' } : { label: 'Belum ada', tone: 'tone-attention' })

export function SourcesTab({ sources, onManage }: { sources: SourceSummary[]; onManage: (source: SourceKind) => void }) {
  const columns: SheetColumn<SourceSummary>[] = [
    {
      key: 'name',
      label: 'Sumber data',
      width: 232,
      sortValue: source => source.name,
      cell: source => (
        <>
          <strong>{source.name}</strong>
          <small>{source.file}</small>
        </>
      ),
    },
    { key: 'use', label: 'Dipakai untuk', width: 184, sortValue: source => source.use, cell: source => source.use },
    {
      key: 'version',
      label: 'Versi dipakai',
      width: 136,
      sortValue: source => source.active?.n ?? 0,
      cell: source =>
        source.active ? (
          <>
            <strong>Versi {source.active.n}</strong>
            <small>{ORIGIN_LABEL[source.active.origin]}</small>
          </>
        ) : (
          '—'
        ),
    },
    {
      key: 'changed',
      label: 'Terakhir diubah',
      width: 144,
      sortValue: source => (source.active ? new Date(source.active.createdAt).getTime() : 0),
      cell: source =>
        source.active ? (
          <>
            {formatDateTime(source.active.createdAt)}
            <small>{source.active.createdBy}</small>
          </>
        ) : (
          '—'
        ),
    },
    {
      key: 'status',
      label: 'Status',
      width: 136,
      sortValue: source => statusOf(source).label,
      cell: source => (
        <span className="resi-cell">
          <span className={`resi-status ${statusOf(source).tone}`}>{statusOf(source).label}</span>
        </span>
      ),
    },
    {
      key: 'action',
      label: 'Aksi',
      width: 104,
      cell: source => (
        <button type="button" className="ds-manage" aria-label={`Kelola ${source.name}`} onClick={() => onManage(source.source)}>
          Kelola
        </button>
      ),
    },
  ]
  return (
    <DataSheet
      className="ds-table"
      title="Sumber data"
      icon={Cable}
      unit="sumber"
      columns={columns}
      rows={sources}
      rowKey={source => source.source}
      searchPlaceholder="Masukkan atau scan nama sumber"
      searchText={source => `${source.name} ${source.file} ${source.use}`}
      emptyText="Belum ada sumber data"
    />
  )
}
