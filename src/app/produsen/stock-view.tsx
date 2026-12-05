'use client'

import { useState } from 'react'
import { Building2, ListFilter, Package } from 'lucide-react'
import { DataSheet } from '@/components/workspace/data-sheet'
import { FilterChips, FilterSelect } from '@/components/workspace/filter-controls'
import { PageHeading } from '@/components/workspace/page-heading'
import { STOCK_STATUSES } from '@/domain/producer/stock'
import type { ProducerStockPage } from '@/server/services/producer-stock-service'
import { stockColumns } from './stock-columns'
import { initialProducerOf, stockFilter, stockFilterChips, stockSearchText } from './stock-filters'

type StockViewProps = { data: ProducerStockPage; initialProducer: string | undefined }

export function StockView({ data, initialProducer }: StockViewProps) {
  const [producerId, setProducerId] = useState(() => initialProducerOf(initialProducer, data.producers))
  const [status, setStatus] = useState('')
  const clear = { producer: () => setProducerId(''), status: () => setStatus('') }
  const chips = stockFilterChips({ producerName: data.producers.find(producer => producer.id === producerId)?.name ?? '', status }).map(chip => ({ ...chip, onRemove: clear[chip.key] }))

  return (
    <>
      <PageHeading crumbs={[{ label: 'Home', href: '/' }, { label: 'Stok Produsen' }]} title="Stok Produsen" description="Pcs per produk dari PO semua produsen: dipesan, sudah dipacking, dan sudah terkirim." />
      <DataSheet
        className="ds-table"
        title="Stok"
        icon={Package}
        unit="produk"
        columns={stockColumns}
        rows={data.rows}
        rowKey={row => row.key}
        searchPlaceholder="Masukkan atau scan nama produk / EAN-13"
        searchText={stockSearchText}
        emptyText="Tidak ada produk untuk filter ini"
        filter={stockFilter(producerId, status)}
        widthKey="bluecore-producer-stock-v1"
        tools={
          <>
            <FilterSelect
              icon={Building2}
              label="Filter produsen"
              value={producerId}
              onChange={setProducerId}
              options={[{ value: '', label: 'Semua produsen' }, ...data.producers.map(producer => ({ value: producer.id, label: producer.name }))]}
            />
            <FilterSelect icon={ListFilter} label="Filter status" value={status} onChange={setStatus} options={[{ value: '', label: 'Semua status' }, ...STOCK_STATUSES.map(option => ({ value: option, label: option }))]} />
          </>
        }
        chips={
          <FilterChips
            chips={chips}
            onClearAll={() => {
              setProducerId('')
              setStatus('')
            }}
          />
        }
      />
    </>
  )
}
