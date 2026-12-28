'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowUpDown, CalendarDays, CircleCheck, Eye, Factory, FileText, ListFilter, X } from 'lucide-react'
import { ColumnMenu } from '@/components/workspace/column-menu'
import { DataSheet } from '@/components/workspace/data-sheet'
import { FilterChips, FilterDate, FilterSelect } from '@/components/workspace/filter-controls'
import { readStored, visibleColumns, writeStored } from '@/components/workspace/data-sheet-logic'
import { PageHeading } from '@/components/workspace/page-heading'
import { issueName } from '@/domain/po/number'
import type { ReprintView } from '@/domain/po/reprint'
import { SHOWN_STATUSES } from '@/domain/po/status'
import type { Role } from '@/domain/roles'
import { useToast } from '@/components/workspace/toast'
import type { PoDetail, PoFormOptions, PoListItem } from '@/server/services/po-service'
import { ExportMenu } from './export-menu'
import { ImportDialog, importedMessage } from './import-dialog'
import { PoActions } from './po-actions'
import { PoDeleteDialog } from './po-delete-dialog'
import { PoDetailDialog } from './po-detail-dialog'
import { PoRejectDialog } from './po-reject-dialog'
import { PoFormDialog } from './po-form-dialog'
import { ReprintBar } from './reprint-bar'
import { RunningDialog } from './running-dialog'
import { StoredLink } from './stored-link'
import { poColumns } from './po-columns'
import { filterPos, PO_DEFAULT_HIDDEN, PO_SORTS, poFilterChips, poSearchText, poTotals, sortFromValue } from './po-filters'

type PoViewProps = {
  items: PoListItem[]
  role: Role
  userId: string
  username: string
  producerName: string
  producers: Array<{ id: string; name: string }>
  initialProducer: string
  options: PoFormOptions | null
  openCreate: boolean
  initialOpenId: string
  requests: ReprintView[]
  stored: { texts: string[]; finished: number }
  tomJerry: boolean
}

type FormState = { kind: 'create' } | { kind: 'edit' | 'delete' | 'reject'; detail: PoDetail } | null

export function PoView({ items, role, userId, username, producerName, producers, initialProducer, options, openCreate, initialOpenId, requests, stored, tomJerry }: PoViewProps) {
  const router = useRouter()
  const notify = useToast()
  const [form, setForm] = useState<FormState>(null)
  const [panel, setPanel] = useState<'running' | 'import' | null>(null)
  const [flash, setFlash] = useState<{ number: string; producer: string } | null>(null)
  const superadmin = role === 'superadmin'
  const title = superadmin ? 'Master PO' : 'PO'
  const [producerId, setProducerId] = useState(producers.some(producer => producer.id === initialProducer) ? initialProducer : '')
  const [deadline, setDeadline] = useState('')
  const [status, setStatus] = useState('')
  const [sortValue, setSortValue] = useState('no-asc')
  const [hidden, setHidden] = useState<string[]>(PO_DEFAULT_HIDDEN)
  const [openId, setOpenId] = useState(items.some(item => item.id === initialOpenId) ? initialOpenId : '')
  const hiddenKey = `bluecore-po-columns-v3-${userId}`

  useEffect(() => {
    if (!openCreate) return
    if (options) setForm({ kind: 'create' })
    router.replace('/po', { scroll: false })
  }, [openCreate, options, router])

  useEffect(() => {
    const stored = readStored(hiddenKey)
    if (Array.isArray(stored) && stored.every(value => typeof value === 'string')) setHidden(stored)
  }, [hiddenKey])

  const changeHidden = (next: string[]) => {
    setHidden(next)
    writeStored(hiddenKey, next)
  }

  const allColumns = useMemo(() => poColumns(role, setOpenId), [role])
  const sort = sortFromValue(sortValue)
  const shownKeys = visibleColumns(
    allColumns.map(column => column.key),
    hidden,
    sort?.key ?? null,
  )
  const columns = allColumns.filter(column => shownKeys.includes(column.key))
  const rows = filterPos(items, { producerId, deadline, status })
  const running = items.filter(item => item.producing)
  const refresh = useCallback(() => router.refresh(), [router])
  const toLogin = useCallback(() => router.replace('/login'), [router])
  const clearFilter = { producer: () => setProducerId(''), deadline: () => setDeadline(''), status: () => setStatus('') }
  const chips = poFilterChips({ producerName: producers.find(producer => producer.id === producerId)?.name ?? '', deadline, status }).map(chip => ({ ...chip, onRemove: clearFilter[chip.key] }))
  const noProducts = !superadmin && stored.finished === 0 && !items.some(item => item.ean13)

  return (
    <div className="page-fill">
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: title }]}
        title={title}
        description={superadmin ? 'PO semua produsen, tanpa harga. Isi per kardus mengikuti standar kardus.' : 'PO dari Bluecore untuk produsen Anda. Isi per kardus mengikuti standar kardus.'}
        actions={<PoActions superadmin={superadmin} producing={running.length} onRunning={() => setPanel('running')} onImport={() => setPanel('import')} onCreate={() => setForm({ kind: 'create' })} />}
      />
      {flash && (
        <div className="po-flash" role="status">
          <CircleCheck size={36} aria-hidden="true" />
          <div>
            <strong>PO terdaftar: {flash.number}</strong>
            <p>{`PO untuk ${flash.producer} sudah tersimpan sebagai versi baru Master PO dan tercatat di Riwayat. Admin ${flash.producer} sekarang bisa membuka PO ini, mengisi tanggal produksi, lalu mencetak label kardus.`}</p>
          </div>
          <button type="button" aria-label="Tutup pesan" onClick={() => setFlash(null)}>
            <X size={20} />
          </button>
        </div>
      )}
      {noProducts && (
        <p className="sa-warning sa-no-po" role="status">
          <FileText size={18} aria-hidden="true" />
          {items.length ? `Produk di PO ${producerName} belum cocok dengan master produk. Hubungi Bluecore.` : `Belum ada PO untuk ${producerName}. Produk dan stok muncul setelah Bluecore memasukkan PO.`}
        </p>
      )}
      {!superadmin && (
        <p className="sa-readonly">
          <Eye size={18} aria-hidden="true" />
          Klik nomor PO untuk mengisi tanggal produksi dan mencetak label.
        </p>
      )}
      <ReprintBar items={requests} role={role} onOpen={setOpenId} onRefresh={refresh} onSessionLost={toLogin} />
      <DataSheet
        key={`${shownKeys.join()}${sortValue}`}
        className="po-table"
        title="Daftar PO"
        icon={FileText}
        unit="PO"
        columns={columns}
        rows={rows}
        rowKey={item => item.id}
        initialSort={sort}
        widthKey={`bluecore-po-cols-v2-${userId}-${shownKeys.join('-')}`}
        expandable
        fill
        headerActions={superadmin ? visible => <ExportMenu ids={visible.map(item => item.id)} total={items.length + stored.finished} /> : undefined}
        searchNote={query => <StoredLink texts={stored.texts} query={query} />}
        searchPlaceholder="Masukkan atau scan nomor PO / produk / EAN-13"
        searchText={poSearchText}
        pinFirst={item => item.reprintOk}
        rowClass={item => (item.reprintOk ? 'is-reprint-ok' : undefined)}
        emptyText={items.length ? 'Tidak ada PO untuk filter ini' : 'Belum ada PO'}
        actions={<span className="po-totals">{poTotals(rows)}</span>}
        chips={
          <FilterChips
            chips={chips}
            onClearAll={() => {
              setProducerId('')
              setDeadline('')
              setStatus('')
            }}
          />
        }
        tools={
          <>
            {superadmin && (
              <FilterSelect
                icon={Factory}
                label="Filter produsen"
                value={producerId}
                onChange={setProducerId}
                options={[{ value: '', label: 'Semua produsen' }, ...producers.map(producer => ({ value: producer.id, label: producer.name }))]}
              />
            )}
            <FilterDate icon={CalendarDays} label="Pilih tanggal deadline" value={deadline} onChange={setDeadline} />
            <FilterSelect
              icon={ArrowUpDown}
              label="Urutkan"
              value={sortValue}
              onChange={setSortValue}
              options={PO_SORTS.filter(option => superadmin || !option.superadminOnly).map(option => ({ value: option.value, label: option.label }))}
              mark={false}
            />
            <FilterSelect
              icon={ListFilter}
              label="Filter status"
              value={status}
              onChange={setStatus}
              options={[{ value: '', label: 'Semua status' }, ...SHOWN_STATUSES.map(option => ({ value: option, label: option }))]}
            />
            <ColumnMenu
              columns={allColumns}
              hidden={hidden.filter(key => allColumns.some(column => column.key === key))}
              defaults={PO_DEFAULT_HIDDEN}
              onChange={changeHidden}
            />
          </>
        }
      />
      {panel === 'running' && (
        <RunningDialog
          items={running}
          superadmin={superadmin}
          onOpen={id => {
            setPanel(null)
            setOpenId(id)
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'import' && (
        <ImportDialog
          onClose={() => setPanel(null)}
          onImported={applied => {
            setPanel(null)
            notify(importedMessage(applied))
            router.refresh()
          }}
        />
      )}
      {openId && (
        <PoDetailDialog
          key={openId}
          id={openId}
          role={role}
          username={username}
          tomJerry={tomJerry}
          onClose={() => setOpenId('')}
          onEdit={detail => setForm({ kind: 'edit', detail })}
          onDelete={detail => setForm({ kind: 'delete', detail })}
          onReject={detail => setForm({ kind: 'reject', detail })}
        />
      )}
      {options && form && (form.kind === 'create' || form.kind === 'edit') && (
        <PoFormDialog
          options={options}
          edit={form.kind === 'edit' ? form.detail : null}
          onClose={() => setForm(null)}
          onSaved={item => {
            setForm(null)
            if (form.kind === 'edit') {
              setOpenId('')
              notify(`${item.number} diubah. Master PO versi baru dipakai.`)
            } else setFlash({ number: item.number, producer: item.producer.name })
            router.refresh()
          }}
        />
      )}
      {options && form?.kind === 'reject' && (
        <PoRejectDialog
          subject={{ ...form.detail, poId: form.detail.id }}
          options={options}
          onClose={() => setForm(null)}
          onRejected={item => {
            setForm(null)
            setOpenId('')
            notify(`${item.number} di-reject. PO dimulai lagi sebagai ${issueName(item.issue)}.`)
            router.refresh()
          }}
        />
      )}
      {form?.kind === 'delete' && (
        <PoDeleteDialog
          detail={form.detail}
          onClose={() => setForm(null)}
          onDeleted={() => {
            setForm(null)
            setOpenId('')
            notify(`${form.detail.number} dihapus.`)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}
