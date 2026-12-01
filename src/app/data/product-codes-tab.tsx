'use client'

import { useState } from 'react'
import { Tags } from 'lucide-react'
import { DataSheet, type SheetColumn } from '@/components/workspace/data-sheet'
import type { ProductCodeItem } from '@/server/services/data-source-service'

type ProductCodesTabProps = { codes: { items: ProductCodeItem[]; manufacturers: Array<{ m: number; name: string }>; warnings: string[] } }

export function ProductCodesTab({ codes }: ProductCodesTabProps) {
  const [onlyReview, setOnlyReview] = useState(false)
  const reviewCount = codes.items.filter(item => item.status === 'Perlu review').length
  const columns: SheetColumn<ProductCodeItem>[] = [
    { key: 'code', label: 'Kode', width: 104, sortValue: item => item.code ?? '', cell: item => <strong>{item.code ?? '—'}</strong> },
    {
      key: 'product',
      label: 'Produk',
      width: 232,
      sortValue: item => `${item.name} ${item.size}`,
      cell: item => (
        <>
          {item.name}
          <small>{item.size}</small>
        </>
      ),
    },
    { key: 'bn', label: 'Awal BN', width: 136, sortValue: item => item.bnPrefixes.join(' '), cell: item => <code>{item.bnPrefixes.join(', ') || '—'}</code> },
    { key: 'ean', label: 'EAN-13', width: 168, sortValue: item => item.ean13, cell: item => <code>{item.ean13}</code> },
    { key: 'po', label: 'PO', width: 64, sortValue: item => item.poCount, cell: item => <span className="sheet-num">{item.poCount}</span> },
    { key: 'producers', label: 'Produsen di PO', width: 152, sortValue: item => item.producerNames.join(' '), cell: item => item.producerNames.join(', ') || '—' },
    {
      key: 'status',
      label: 'Status',
      width: 200,
      sortValue: item => item.status,
      cell: item => (
        <span className="resi-cell">
          <span className={`resi-status ${item.status === 'Cocok' ? 'tone-done' : 'tone-attention'}`}>{item.status}</span>
          {item.reasons.length > 0 && <small>{item.reasons.join('; ')}</small>}
        </span>
      ),
    },
  ]
  return (
    <>
      {codes.warnings.length > 0 && (
        <details className="ds-diff is-ready ds-codes-warn">
          <summary>Perlu diperhatikan ({codes.warnings.length})</summary>
          <ul>
            {codes.warnings.map(warning => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
      {codes.manufacturers.length > 0 && (
        <details className="ds-diff ds-codes-warn">
          <summary>Daftar manufacturer ({codes.manufacturers.length})</summary>
          <ul>
            {codes.manufacturers.map(manufacturer => (
              <li key={manufacturer.m}>
                M{manufacturer.m} · {manufacturer.name}
              </li>
            ))}
          </ul>
        </details>
      )}
      <DataSheet
        className="ds-table"
        title="Kode produk: BN, EAN-13, PO"
        icon={Tags}
        unit="produk"
        columns={columns}
        rows={codes.items}
        rowKey={item => item.ean13}
        filter={item => !onlyReview || item.status === 'Perlu review'}
        searchPlaceholder="Masukkan atau scan kode / produk / EAN-13"
        searchText={item => `${item.code ?? ''} ${item.name} ${item.size} ${item.ean13}`}
        emptyText={onlyReview ? 'Tidak ada produk yang perlu review' : 'Belum ada produk. Impor Master EAN-13 dulu.'}
        tools={
          <button type="button" className="ds-problem-toggle" aria-pressed={onlyReview} onClick={() => setOnlyReview(value => !value)}>
            Perlu review ({reviewCount})
          </button>
        }
      />
    </>
  )
}
