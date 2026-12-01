'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarDays, CircleCheck, Eye, Factory, FilePlus2, FileText, Upload, X } from 'lucide-react'
import { ColumnMenu } from '@/components/workspace/column-menu'
import { DataSheet } from '@/components/workspace/data-sheet'
import { readStored, visibleColumns, writeStored } from '@/components/workspace/data-sheet-logic'
import { PageHeading } from '@/components/workspace/page-heading'
import { SHOWN_STATUSES } from '@/domain/po/status'
import type { Role } from '@/domain/roles'
import { useToast } from '@/components/workspace/toast'
import type { PoDetail, PoFormOptions, PoListItem } from '@/server/services/po-service'
import { PoDeleteDialog } from './po-delete-dialog'
import { PoDetailDialog } from './po-detail-dialog'
import { PoFormDialog } from './po-form-dialog'
import { ReprintRequestList } from './reprint-requests'
import type { ReprintView } from '@/domain/po/reprint'
import { poColumns } from './po-columns'
import { filterPos, PO_DEFAULT_HIDDEN, PO_SORTS, poSearchText, poTotals, sortFromValue } from './po-filters'

type PoViewProps = {
  items: PoListItem[]
  role: Role
  userId: string
  producerName: string
  producers: Array<{ id: string; name: string }>
  initialProducer: string
  options: PoFormOptions | null
  openCreate: boolean
  initialOpenId: string
  requests: ReprintView[]
}

type FormState = { kind: 'create' } | { kind: 'edit'; detail: PoDetail } | { kind: 'delete'; detail: PoDetail } | null

export function PoView({ items, role, userId, producerName, producers, initialProducer, options, openCreate, initialOpenId, requests }: PoViewProps) {
  const router = useRouter()
  const notify = useToast()
  const [form, setForm] = useState<FormState>(null)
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
  const running = items.filter(item => item.producing && (producerId === '' || item.producer.id === producerId))
  const filtered = producerId !== '' || deadline !== '' || status !== ''
  const noProducts = !superadmin && !items.some(item => item.ean13)

  return (
    <>
      <PageHeading
        crumbs={[{ label: 'Home', href: '/' }, { label: title }]}
        title={title}
        description={superadmin ? 'PO semua produsen, tanpa harga. Isi per kardus mengikuti 03B.' : 'PO dari Bluecore untuk produsen Anda. Isi per kardus mengikuti 03B.'}
        actions={
          superadmin && (
            <>
              {options && (
                <button type="button" className="po-action is-primary" onClick={() => setForm({ kind: 'create' })}>
                  <FilePlus2 size={17} aria-hidden="true" />
                  Buat PO
                </button>
              )}
              <Link className="po-action" href="/data">
                <Upload size={17} aria-hidden="true" />
                Impor Master PO
              </Link>
            </>
          )
        }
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
      <div className="po-layout">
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
        searchPlaceholder="Masukkan atau scan nomor PO / produk / EAN-13"
        searchText={poSearchText}
        emptyText={items.length ? 'Tidak ada PO untuk filter ini' : 'Belum ada PO'}
        actions={<span className="po-totals">{poTotals(rows)}</span>}
        tools={
          <>
            {superadmin && (
              <select aria-label="Filter produsen" value={producerId} onChange={event => setProducerId(event.target.value)}>
                <option value="">Semua produsen</option>
                {producers.map(producer => (
                  <option key={producer.id} value={producer.id}>
                    {producer.name}
                  </option>
                ))}
              </select>
            )}
            <label className="po-date">
              <CalendarDays size={17} aria-hidden="true" />
              <span className="sr-only">Deadline</span>
              <input type="date" aria-label="Pilih tanggal deadline" value={deadline} onChange={event => setDeadline(event.target.value)} />
            </label>
            <select aria-label="Urutkan" value={sortValue} onChange={event => setSortValue(event.target.value)}>
              {PO_SORTS.filter(option => superadmin || !option.superadminOnly).map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select aria-label="Filter status" value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">Semua status</option>
              {SHOWN_STATUSES.map(option => (
                <option key={option}>{option}</option>
              ))}
            </select>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setProducerId('')
                  setDeadline('')
                  setStatus('')
                }}
              >
                Hapus filter
              </button>
            )}
            <ColumnMenu
              columns={allColumns}
              hidden={hidden.filter(key => allColumns.some(column => column.key === key))}
              defaults={PO_DEFAULT_HIDDEN}
              onChange={changeHidden}
            />
          </>
        }
      />
      <aside className="sop-panel ob-panel ob-running po-running" aria-label="Sedang Diproduksi">
        <header>
          <h2>
            <Factory size={19} aria-hidden="true" />
            Sedang Diproduksi <span className="ob-new-count">{running.length}</span>
          </h2>
        </header>
        <div className="ds-scroll ob-inner-table">
          <table>
            <thead>
              <tr>
                <th scope="col">No. PO</th>
              </tr>
            </thead>
            <tbody>
              {running.length ? (
                running.map(item => (
                  <tr key={item.id}>
                    <th scope="row">
                      <button type="button" className="po-open" aria-label={`Buka ${item.number}`} onClick={() => setOpenId(item.id)}>
                        {item.number.split('/').map((part, index, parts) => (
                          <Fragment key={index}>
                            {part}
                            {index < parts.length - 1 && (
                              <>
                                /<wbr />
                              </>
                            )}
                          </Fragment>
                        ))}
                      </button>
                    </th>
                  </tr>
                ))
              ) : (
                <tr>
                  <td>Belum ada PO yang sedang diproduksi</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </aside>
      </div>
      <ReprintRequestList items={requests} title="Permintaan cetak ulang dari Admin" superadmin={superadmin} onDecided={() => router.refresh()} onSessionLost={() => router.replace('/login')} />
      {openId && (
        <PoDetailDialog
          key={openId}
          id={openId}
          role={role}
          onClose={() => setOpenId('')}
          onEdit={detail => setForm({ kind: 'edit', detail })}
          onDelete={detail => setForm({ kind: 'delete', detail })}
        />
      )}
      {options && form && form.kind !== 'delete' && (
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
      {form?.kind === 'delete' && (
        <PoDeleteDialog
          detail={form.detail}
          onClose={() => setForm(null)}
          onDeleted={() => {
            setForm(null)
            setOpenId('')
            router.refresh()
          }}
        />
      )}
    </>
  )
}
