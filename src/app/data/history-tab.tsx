'use client'

import { useState } from 'react'
import { History } from 'lucide-react'
import { DataSheet, type SheetColumn } from '@/components/workspace/data-sheet'
import { formatDateTime } from '@/lib/format'
import type { HistoryEntry, SourceSummary } from '@/server/services/data-source-service'

const ACTION_LABEL = { impor: 'Impor file', aplikasi: 'Diubah di aplikasi', pulihkan: 'Pulihkan versi' } as const

export function HistoryTab({ history, sources }: { history: HistoryEntry[]; sources: SourceSummary[] }) {
  const [source, setSource] = useState('all')
  const nameOf = (kind: string) => sources.find(item => item.source === kind)?.name ?? kind
  const columns: SheetColumn<HistoryEntry>[] = [
    { key: 'at', label: 'Waktu', width: 152, sortValue: entry => new Date(entry.createdAt).getTime(), cell: entry => formatDateTime(entry.createdAt) },
    { key: 'by', label: 'Oleh', width: 144, sortValue: entry => entry.createdBy, cell: entry => entry.createdBy },
    { key: 'source', label: 'Sumber', width: 184, sortValue: entry => nameOf(entry.source), cell: entry => nameOf(entry.source) },
    {
      key: 'action',
      label: 'Perubahan',
      width: 168,
      sortValue: entry => ACTION_LABEL[entry.origin],
      cell: entry => (
        <>
          <strong>{ACTION_LABEL[entry.origin]}</strong>
          <small>{entry.label}</small>
        </>
      ),
    },
    { key: 'before', label: 'Sebelum', width: 120, cell: entry => (entry.n > 1 ? `Versi ${entry.n - 1}` : '—') },
    {
      key: 'after',
      label: 'Sesudah',
      width: 200,
      cell: entry => (
        <>
          <strong>Versi {entry.n}</strong>
          <small>{entry.summary}</small>
        </>
      ),
    },
    { key: 'note', label: 'Catatan', width: 192, cell: entry => entry.note ?? '—' },
  ]
  return (
    <DataSheet
      className="ds-table"
      title="Riwayat perubahan"
      icon={History}
      unit="catatan"
      columns={columns}
      rows={history}
      rowKey={entry => `${entry.source}-${entry.n}`}
      filter={entry => source === 'all' || entry.source === source}
      searchPlaceholder="Masukkan atau scan kata di riwayat"
      searchText={entry => `${entry.createdBy} ${nameOf(entry.source)} ${entry.label} ${entry.summary} ${entry.note ?? ''}`}
      emptyText="Belum ada perubahan"
      initialSort={{ key: 'at', direction: 'desc' }}
      tools={
        <select aria-label="Filter sumber" value={source} onChange={event => setSource(event.target.value)}>
          <option value="all">Semua sumber</option>
          {sources.map(item => (
            <option key={item.source} value={item.source}>
              {item.name}
            </option>
          ))}
        </select>
      }
    />
  )
}
