'use client'

import { useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { Building2, CalendarDays, ChevronLeft, ChevronRight, Film, ScanLine, Search, UserRound } from 'lucide-react'
import { FilterDate, FilterSelect } from '@/components/workspace/filter-controls'
import { PageHeading } from '@/components/workspace/page-heading'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { RECORDING_KINDS, type RecordingKind } from '@/domain/recordings/rules'
import type { RecordingFilter, RecordingPage } from '@/server/services/recording-archive-service'
import { RecordingDrawer } from './recording-drawer'
import { archiveColumns } from './video-columns'

const KIND_LABEL: Record<RecordingKind, string> = { semua: 'Semua rekaman', packing: 'Packing', dibatalkan: 'Dibatalkan', manual: 'Ada ketik manual', hold: 'Legal hold' }

type VideosViewProps = { page: RecordingPage; filter: RecordingFilter; superadmin: boolean; openId: string | null }

const queryOf = (filter: RecordingFilter): string => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filter)) if (value !== undefined && value !== '' && !(key === 'jenis' && value === 'semua') && !(key === 'halaman' && value === 1)) params.set(key, String(value))
  const text = params.toString()
  return text ? `?${text}` : ''
}

export function VideosView({ page, filter, superadmin, openId }: VideosViewProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [search, setSearch] = useState(filter.cari ?? '')
  const [open, setOpen] = useState<string | null>(openId)
  const go = (changes: Partial<RecordingFilter>, keepPage = false): void => router.replace(`${pathname}${queryOf({ ...filter, ...(keepPage ? {} : { halaman: 1 }), ...changes })}`, { scroll: false })
  const columns = archiveColumns(superadmin)
  const kind = filter.jenis ?? 'semua'
  const from = page.total === 0 ? 0 : (page.page - 1) * page.pageSize + 1
  const to = Math.min(page.page * page.pageSize, page.total)
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize))
  const filtered = Boolean(filter.cari || filter.stasiun || filter.packer || filter.tanggal || filter.produsen || kind !== 'semua')
  return (
    <>
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: 'Arsip Video' }]}
        title="Arsip Video"
        description="Temukan momen yang tepat. Selesaikan komplain dengan bukti."
        actions={
          <div className="vr-count">
            <Film size={18} aria-hidden="true" />
            <strong>{page.counts.semua}</strong>
            <span>catatan rekaman</span>
          </div>
        }
      />
      <section className="vr-search-panel" aria-label="Cari rekaman">
        <div className="vr-search-heading">
          <span className="vr-search-symbol">
            <Search size={22} aria-hidden="true" />
          </span>
          <p>Scan barcode, masukkan nomor PO, atau nama produk untuk melihat bukti packing.</p>
        </div>
        <form
          className="vr-main-search"
          onSubmit={event => {
            event.preventDefault()
            go({ cari: search.trim() || undefined })
          }}
        >
          <Search size={20} aria-hidden="true" />
          <input aria-label="Cari nomor PO atau kode kardus" placeholder="Scan barcode, nomor PO, atau nama produk…" value={search} maxLength={120} autoComplete="off" onChange={event => setSearch(event.target.value)} />
          <kbd aria-hidden="true">↵</kbd>
          <Button type="submit">Cari rekaman</Button>
        </form>
      </section>
      <section className="op-panel vr-records" aria-label="Daftar rekaman">
        <div className="vr-table-top">
          <div className="vr-kinds" role="group" aria-label="Jenis rekaman">
            {RECORDING_KINDS.map(item => (
              <button key={item} type="button" className={item === kind ? 'is-active' : ''} aria-pressed={item === kind} onClick={() => go({ jenis: item === 'semua' ? undefined : item })}>
                {KIND_LABEL[item]}
                <span>{page.counts[item]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="vr-filter-row">
          <FilterSelect icon={ScanLine} label="Filter stasiun" value={filter.stasiun ?? ''} onChange={value => go({ stasiun: value || undefined })} options={[{ value: '', label: 'Semua stasiun' }, ...page.options.stations.map(station => ({ value: station, label: station }))]} />
          <FilterSelect icon={UserRound} label="Filter packer" value={filter.packer ?? ''} onChange={value => go({ packer: value || undefined })} options={[{ value: '', label: 'Semua packer' }, ...page.options.packers.map(packer => ({ value: packer.id, label: packer.name }))]} />
          <FilterDate icon={CalendarDays} label="Filter tanggal rekaman" value={filter.tanggal ?? ''} onChange={value => go({ tanggal: value || undefined })} />
          {superadmin && <FilterSelect icon={Building2} label="Filter produsen" value={filter.produsen ?? ''} onChange={value => go({ produsen: value || undefined })} options={[{ value: '', label: 'Semua produsen' }, ...page.options.producers.map(producer => ({ value: producer.id, label: producer.name }))]} />}
          <button
            type="button"
            className="vr-reset"
            disabled={!filtered}
            onClick={() => {
              setSearch('')
              router.replace(pathname, { scroll: false })
            }}
          >
            Reset filter
          </button>
          <span className="vr-found">{page.total} rekaman ditemukan</span>
        </div>
        <div className="vr-table-wrap">
          <Table className="op-data-table vr-table">
            <TableHeader>
              <TableRow>
                {columns.map(column => (
                  <TableHead key={column.key} data-col={column.key}>
                    {column.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.items.map(row => (
                <TableRow key={row.id} className={row.id === open ? 'vr-selected' : undefined}>
                  {columns.map(column => (
                    <TableCell key={column.key} data-col={column.key}>
                      {column.cell(row, setOpen)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {page.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columns.length}>
                    <div className="op-empty">
                      <Search size={32} aria-hidden="true" />
                      <strong>Rekaman belum ditemukan</strong>
                      <span>Periksa nomor PO atau ubah filter pencarian.</span>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <div className="op-table-footer vr-footer">
          <span>
            Menampilkan {from}–{to} dari {page.total} rekaman
          </span>
          <div>
            <Button variant="outline" size="sm" className="vr-page-button" aria-label="Halaman sebelumnya" disabled={page.page <= 1} onClick={() => go({ halaman: page.page - 1 }, true)}>
              <ChevronLeft size={15} aria-hidden="true" />
            </Button>
            <span>
              {page.page} / {pages}
            </span>
            <Button variant="outline" size="sm" className="vr-page-button" aria-label="Halaman berikutnya" disabled={page.page >= pages} onClick={() => go({ halaman: page.page + 1 }, true)}>
              <ChevronRight size={15} aria-hidden="true" />
            </Button>
          </div>
        </div>
      </section>
      <RecordingDrawer id={open} onClose={() => setOpen(null)} onChanged={() => router.refresh()} />
    </>
  )
}
