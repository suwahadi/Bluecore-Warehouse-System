'use client'

import { Cable } from 'lucide-react'
import { DataSheet } from '@/components/workspace/data-sheet'
import { sourceColumns } from './source-columns'
import { sourceRowInfo, sourceRowKey, type SourceRow } from './source-rows'

export function SourcesTab({ rows, onManage }: { rows: SourceRow[]; onManage: (row: SourceRow) => void }) {
  return (
    <DataSheet
      className="ds-table"
      title="Sumber data"
      icon={Cable}
      unit="sumber"
      columns={sourceColumns(onManage)}
      rows={rows}
      rowKey={sourceRowKey}
      initialSort={{ key: 'status', direction: 'asc' }}
      searchPlaceholder="Masukkan atau scan nama sumber"
      searchText={row => `${sourceRowInfo(row).name} ${sourceRowInfo(row).file} ${sourceRowInfo(row).use}`}
      emptyText="Belum ada sumber data"
    />
  )
}
