'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Archive, Factory } from 'lucide-react'
import { DataSheet } from '@/components/workspace/data-sheet'
import { FilterChips, FilterSelect } from '@/components/workspace/filter-controls'
import { PageHeading } from '@/components/workspace/page-heading'
import { useToast } from '@/components/workspace/toast'
import { issueName } from '@/domain/po/number'
import type { Role } from '@/domain/roles'
import type { PoFormOptions } from '@/server/services/po-service'
import type { StoredPo, StoredPoDetail } from '@/server/services/stored-po-service'
import { storedSearchText } from '../po-filters'
import { PoRejectDialog } from '../po-reject-dialog'
import { storedColumns } from './stored-columns'
import { StoredDetailDialog } from './stored-detail-dialog'

type StoredFilter = { kind: 'semua' | StoredPo['kind']; producerId: string }

type Producer = { id: string; name: string }

const KINDS = [
  { value: 'semua', label: 'Semua' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'reject', label: 'Reject' },
] as const

export const filterStored = (rows: StoredPo[], { kind, producerId }: StoredFilter): StoredPo[] => rows.filter(row => (kind === 'semua' || row.kind === kind) && (!producerId || row.producer.id === producerId))

type StoredTableProps = { rows: StoredPo[]; role: Role; userId: string; producers: Producer[]; initialQuery: string; onOpen: (id: string) => void }

export function StoredTable({ rows, role, userId, producers, initialQuery, onOpen }: StoredTableProps) {
  const [filter, setFilter] = useState<StoredFilter>({ kind: 'semua', producerId: '' })
  const columns = useMemo(() => storedColumns(role, onOpen), [role, onOpen])
  const producer = producers.find(item => item.id === filter.producerId)
  const chooseProducer = (producerId: string) => setFilter(current => ({ ...current, producerId }))
  return (
    <DataSheet
      className="po-table"
      title="PO Tersimpan"
      icon={Archive}
      unit="PO"
      columns={columns}
      rows={filterStored(rows, filter)}
      rowKey={row => row.id}
      initialSort={{ key: 'closed', direction: 'desc' }}
      initialQuery={initialQuery}
      widthKey={`bluecore-po-tersimpan-cols-v1-${role}-${userId}`}
      expandable
      fill
      searchPlaceholder="Masukkan atau scan nomor PO / produk / surat jalan"
      searchText={storedSearchText}
      emptyText={rows.length > 0 ? 'Tidak ada PO untuk filter ini' : 'Belum ada PO yang selesai.'}
      chips={producer && <FilterChips chips={[{ key: 'producer', label: `Produsen: ${producer.name}`, onRemove: () => chooseProducer('') }]} onClearAll={() => chooseProducer('')} />}
      tools={
        <>
          <div className="po-kinds" role="group" aria-label="Jenis PO Tersimpan">
            {KINDS.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={filter.kind === value} onClick={() => setFilter(current => ({ ...current, kind: value }))}>
                {label}
                <span>{filterStored(rows, { ...filter, kind: value }).length.toLocaleString('id-ID')}</span>
              </button>
            ))}
          </div>
          {role === 'superadmin' && (
            <FilterSelect
              icon={Factory}
              label="Filter produsen"
              value={filter.producerId}
              onChange={chooseProducer}
              options={[{ value: '', label: 'Semua produsen' }, ...producers.map(item => ({ value: item.id, label: item.name }))]}
            />
          )}
        </>
      }
    />
  )
}

const producersOf = (rows: StoredPo[]): Producer[] => [...new Map(rows.map(row => [row.producer.id, row.producer])).values()].sort((a, b) => a.name.localeCompare(b.name))

type StoredViewProps = { rows: StoredPo[]; role: Role; userId: string; options: PoFormOptions | null; initialQuery: string }

export function StoredView({ rows, role, userId, options, initialQuery }: StoredViewProps) {
  const router = useRouter()
  const notify = useToast()
  const [openId, setOpenId] = useState('')
  const [rejecting, setRejecting] = useState<(StoredPoDetail & { poId: string }) | null>(null)
  const title = role === 'superadmin' ? 'Master PO' : 'PO'
  return (
    <div className="page-fill">
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: title, href: '/po' }, { label: 'PO Tersimpan' }]}
        title="PO Tersimpan"
        description="PO yang semua kardusnya sudah Terkirim, dan terbitan lama yang di-reject."
      />
      <StoredTable key={initialQuery} rows={rows} role={role} userId={userId} producers={producersOf(rows)} initialQuery={initialQuery} onOpen={setOpenId} />
      {openId && <StoredDetailDialog key={openId} id={openId} onClose={() => setOpenId('')} onReject={options ? setRejecting : undefined} />}
      {options && rejecting && (
        <PoRejectDialog
          subject={rejecting}
          options={options}
          onClose={() => setRejecting(null)}
          onRejected={item => {
            setRejecting(null)
            setOpenId('')
            notify(`${item.number} di-reject. PO dimulai lagi sebagai ${issueName(item.issue)} di Daftar PO.`)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
