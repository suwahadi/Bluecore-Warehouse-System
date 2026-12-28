'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Factory, FileText, ListChecks, ListFilter, PenLine, Scale, Search } from 'lucide-react'
import { DataSheet } from '@/components/workspace/data-sheet'
import { FilterChips, FilterSelect, FilterToggle } from '@/components/workspace/filter-controls'
import { PageHeading } from '@/components/workspace/page-heading'
import { CARTON_FILTER_LABEL, CARTON_FILTER_STATUSES, type CartonFilter } from '@/domain/po/carton-filter'
import type { Role } from '@/domain/roles'
import type { CartonListPage } from '@/server/services/carton-list-service'
import { columnsFor } from './carton-columns'
import { cartonFilterChips, cartonQuery } from './carton-filters'

const SEARCH_LABEL = 'Cari nomor PO, kardus, produk, atau scan label'
const SEARCH_WAIT_MS = 350

const count = (value: number): string => value.toLocaleString('id-ID')

type CartonListViewProps = { page: CartonListPage; filter: CartonFilter; role: Role; userId: string }

export function CartonListView({ page, filter, role, userId }: CartonListViewProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [search, setSearch] = useState(filter.cari ?? '')
  const columns = useMemo(() => columnsFor(role), [role])
  const sent = useRef(filter.cari ?? '')
  const go = useCallback((changes: Partial<CartonFilter>): void => router.replace(`${pathname}${cartonQuery({ ...filter, ...changes })}`, { scroll: false }), [router, pathname, filter])
  const find = useCallback(
    (text: string): void => {
      if (text.trim() === sent.current) return
      sent.current = text.trim()
      go({ cari: sent.current || undefined })
    },
    [go],
  )

  useEffect(() => {
    if (filter.cari !== undefined || sent.current === '') return
    sent.current = ''
    setSearch('')
  }, [filter.cari])

  useEffect(() => {
    const timer = setTimeout(() => find(search), SEARCH_WAIT_MS)
    return () => clearTimeout(timer)
  }, [search, find])

  const chips = cartonFilterChips(filter, page.producers.find(producer => producer.id === filter.produsen)?.name ?? '').map(chip => ({ ...chip, onRemove: () => go({ [chip.key]: undefined }) }))
  const filtered = chips.length > 0 || Boolean(filter.cari)
  return (
    <div className="page-fill">
      <PageHeading crumbs={[{ label: 'Home', href: '/' }, { label: 'List Kardus' }]} title="List Kardus" description="Kardus yang labelnya sudah dicetak. Kardus yang selesai dipacking langsung siap kirim." />
      <DataSheet
        title="Kardus"
        icon={ListChecks}
        unit="kardus"
        className="carton-list"
        fill
        columns={columns}
        rows={page.rows}
        rowKey={row => row.id}
        widthKey={`bluecore-kardus-cols-v1-${role}-${userId}`}
        emptyText={filtered ? 'Tidak ada PO ID Kardus untuk filter ini' : 'Belum ada label yang dicetak'}
        actions={page.total > page.rows.length && <span className="po-totals">{`${count(page.rows.length)} dari ${count(page.total)} kardus tampil. Persempit dengan filter.`}</span>}
        chips={<FilterChips chips={chips} onClearAll={() => go({ berat: undefined, produsen: undefined, status: undefined, po: undefined })} />}
        tools={
          <>
            <label className="resi-db-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">{SEARCH_LABEL}</span>
              <input
                placeholder={SEARCH_LABEL}
                value={search}
                maxLength={120}
                autoComplete="off"
                onChange={event => setSearch(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') find(search)
                }}
              />
            </label>
            <FilterToggle icon={Scale} label="Hanya berat menyimpang" on={filter.berat === 'menyimpang'} onChange={on => go({ berat: on ? 'menyimpang' : undefined })} />
            <FilterToggle icon={PenLine} label="Hanya berat ditulis manual" on={filter.berat === 'manual'} onChange={on => go({ berat: on ? 'manual' : undefined })} />
            {role === 'superadmin' && (
              <FilterSelect
                icon={Factory}
                label="Filter produsen"
                value={filter.produsen ?? ''}
                onChange={value => go({ produsen: value || undefined, po: undefined })}
                options={[{ value: '', label: 'Semua produsen' }, ...page.producers.map(producer => ({ value: producer.id, label: producer.name }))]}
              />
            )}
            <FilterSelect
              icon={ListFilter}
              label="Filter status"
              value={filter.status ?? ''}
              onChange={value => go({ status: CARTON_FILTER_STATUSES.find(status => status === value) })}
              options={[{ value: '', label: 'Semua status' }, ...CARTON_FILTER_STATUSES.map(status => ({ value: status, label: CARTON_FILTER_LABEL[status] }))]}
            />
            <FilterSelect icon={FileText} label="Filter PO" value={filter.po ?? ''} onChange={value => go({ po: value || undefined })} options={[{ value: '', label: 'Semua PO' }, ...page.numbers.map(number => ({ value: number, label: number }))]} />
          </>
        }
      />
    </div>
  )
}
