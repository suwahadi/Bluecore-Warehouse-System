'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, Pencil, Printer, Trash2, TriangleAlert, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { preparationMessage, shortDate } from '@/domain/po/lots'
import type { ReprintView } from '@/domain/po/reprint'
import type { Role } from '@/domain/roles'
import { apiGet, apiSend, errorMessageOf } from '@/lib/api-client'
import type { CartonRow, PoDetail } from '@/server/services/po-service'
import type { StickerData } from '@/server/services/production-service'
import { BatchLabelPanel, BatchSample } from './batch-label-panel'
import { CartonTable } from './carton-table'
import { LotsForm } from './lots-form'
import { CartonPrintControls } from './print-section'
import { PrintStickers } from './print-stickers'
import { ReprintRequestList } from './reprint-requests'
import { UnpackDialog } from './unpack-dialog'

type PoDetailDialogProps = { id: string; role: Role; username: string; tomJerry: boolean; onClose: () => void; onEdit?: (detail: PoDetail) => void; onDelete?: (detail: PoDetail) => void }

const count = (value: number): string => value.toLocaleString('id-ID')

const subtitleOf = (detail: PoDetail): string => {
  const carton = detail.perBox && detail.box ? `${detail.cartons.total} kardus ${detail.box.replace('Kardus ', '')} isi ${detail.perBox}` : 'isi per kardus belum ada'
  return `${detail.producer.name} · ${detail.product} ${detail.variant} · ${count(detail.qty)} pcs · ${carton}`
}

export function PoDetailDialog({ id, role, username, tomJerry, onClose, onEdit, onDelete }: PoDetailDialogProps) {
  const router = useRouter()
  const admin = role === 'admin'
  const [detail, setDetail] = useState<PoDetail | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [stickers, setStickers] = useState<StickerData[]>([])
  const [batchOpen, setBatchOpen] = useState(false)
  const [sampleOpen, setSampleOpen] = useState(false)
  const [unpacking, setUnpacking] = useState<(CartonRow & { id: string }) | null>(null)
  const batchPanel = useRef<HTMLDivElement>(null)

  const sessionLost = useCallback(() => router.replace('/login'), [router])

  useEffect(() => {
    let active = true
    apiGet(`/api/v1/purchase-orders/${id}`).then(result => {
      if (!active) return
      if (result.status === 401) return sessionLost()
      if (!result.ok) return setError(errorMessageOf(result))
      setDetail(result.data.purchaseOrder)
    })
    return () => {
      active = false
    }
  }, [id, sessionLost])

  const updated = (next: PoDetail, text: string) => {
    setDetail(next)
    setMessage(text)
    setError('')
    router.refresh()
  }

  const print = async (request: { from: number; to: number } | { index: number; requestId: string }) => {
    setBusy(true)
    setError('')
    setMessage('')
    const result = await apiSend(`/api/v1/purchase-orders/${id}/prints`, 'POST', request)
    setBusy(false)
    if (result.status === 401) return sessionLost()
    if (!result.ok) return setError(errorMessageOf(result))
    updated(result.data.purchaseOrder, result.data.message)
    setStickers(result.data.stickers)
  }

  const printDone = useCallback(() => setStickers([]), [])

  const printApproved = (request: ReprintView) => {
    if (request.kind === 'label' && request.index !== null) return void print({ index: request.index, requestId: request.id })
    setBatchOpen(true)
    requestAnimationFrame(() => batchPanel.current?.scrollIntoView({ block: 'center' }))
  }

  const askReprint = async (body: { kind: 'label'; index: number; reason: string }) => {
    setBusy(true)
    setError('')
    setMessage('')
    const result = await apiSend(`/api/v1/purchase-orders/${id}/reprint-requests`, 'POST', body)
    setBusy(false)
    if (result.status === 401) return sessionLost()
    if (!result.ok) return setError(errorMessageOf(result))
    updated(result.data.purchaseOrder, 'Permintaan cetak ulang dikirim ke Superadmin.')
  }

  const reload = async () => {
    const result = await apiGet(`/api/v1/purchase-orders/${id}`)
    if (result.status === 401) return sessionLost()
    if (result.ok) setDetail(result.data.purchaseOrder)
    router.refresh()
  }

  const job = detail?.job ?? null

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog ob-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>{detail?.number ?? 'PO'}</DialogTitle>
          <DialogDescription>{detail ? subtitleOf(detail) : 'Memuat PO…'}</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          {detail && role === 'superadmin' && (
            <div className="ds-buttons">
              <button type="button" onClick={() => onEdit?.(detail)}>
                <Pencil size={17} aria-hidden="true" />
                Ubah PO
              </button>
              <button type="button" disabled={detail.lockState === 'printed'} title={detail.lockState === 'printed' ? 'Label sudah dicetak atau barang sudah dipick' : undefined} onClick={() => onDelete?.(detail)}>
                <Trash2 size={17} aria-hidden="true" />
                Hapus PO
              </button>
            </div>
          )}
          {message && (
            <p role="status" className="ds-saved ob-flush">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="sa-error ob-flush">
              {error}
            </p>
          )}
          {detail && (
            <>
              {detail.changes.length > 0 && (
                <p className="ob-notice">
                  <TriangleAlert size={18} aria-hidden="true" />
                  PO berubah di Bluecore: {detail.changes.join(', ')}. Simpan ulang tanggal produksi supaya memakai data baru.
                </p>
              )}
              {detail.packingNotes.map(note => (
                <p key={note} className="ob-notice">
                  <TriangleAlert size={18} aria-hidden="true" />
                  {note}.
                </p>
              ))}
              {job && (
                <dl className="ob-cards ob-numbers">
                  {(
                    [
                      ['Diminta', detail.numbers.asked],
                      ['Dipacking', detail.numbers.packed],
                      ['Hold', detail.numbers.held],
                      ['Sisa PO (outstanding)', detail.numbers.left],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{count(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {detail.problems.length > 0 && !job ? (
                <p className="sa-error ob-flush">{preparationMessage(detail.problems)}</p>
              ) : admin ? (
                <LotsForm key={job?.lots.map(lot => `${lot.bn}${lot.from}`).join() ?? 'baru'} detail={detail} onSaved={updated} onSessionLost={sessionLost} />
              ) : job ? (
                <section>
                  <h3>
                    <CalendarDays size={18} aria-hidden="true" />
                    BN dan ED
                  </h3>
                  <p>{job.lots.map(lot => `${lot.bn}, ED ${shortDate(lot.ed)} (kardus ${lot.from}–${lot.to})`).join('; ')}</p>
                </section>
              ) : (
                <p className="ds-hint">Admin produsen belum mengisi tanggal produksi.</p>
              )}
              {job && admin && (
                <section>
                  <h3>
                    <Printer size={18} aria-hidden="true" />
                    Cetak label
                  </h3>
                  <div className="ds-buttons">
                    <button type="button" className={detail.batchLabels.length ? undefined : 'is-primary'} aria-expanded={batchOpen} onClick={() => setBatchOpen(current => !current)}>
                      <Printer size={17} aria-hidden="true" />
                      Cetak label batch
                    </button>
                    <button type="button" aria-expanded={sampleOpen} onClick={() => setSampleOpen(current => !current)}>
                      {sampleOpen ? 'Tutup contoh label batch' : 'Lihat contoh label batch'}
                    </button>
                  </div>
                  {batchOpen && <BatchLabelPanel ref={batchPanel} detail={detail} tomJerry={tomJerry} onSaved={updated} onError={setError} onSessionLost={sessionLost} />}
                  {sampleOpen && <BatchSample detail={detail} />}
                </section>
              )}
              {job && (
                <CartonTable
                  detail={detail}
                  admin={admin}
                  busy={busy}
                  controls={
                    <>
                      {admin && <CartonPrintControls key={job.cartons.filter(carton => carton.print).length} detail={detail} busy={busy} onPrint={(from, to) => print({ from, to })} />}
                      <ReprintRequestList
                        items={detail.reprints}
                        title="Permintaan cetak ulang"
                        superadmin={role === 'superadmin'}
                        printBusy={busy}
                        onPrint={admin ? printApproved : undefined}
                        onDecided={() => void reload()}
                        onSessionLost={sessionLost}
                      />
                    </>
                  }
                  onReprint={(index, requestId) => print({ index, requestId })}
                  onRequest={(index, reason) => void askReprint({ kind: 'label', index, reason })}
                  onUnpack={setUnpacking}
                />
              )}
              {job && unpacking && (
                <UnpackDialog
                  detail={detail}
                  carton={unpacking}
                  total={job.cartons.length}
                  username={username}
                  onClose={() => setUnpacking(null)}
                  onDone={next => {
                    updated(next, `Packing kardus ${unpacking.index} dibatalkan. Kardus kembali Siap packing.`)
                    setUnpacking(null)
                  }}
                />
              )}
            </>
          )}
        </div>
      </DialogContent>
      <PrintStickers stickers={stickers} onDone={printDone} />
    </Dialog>
  )
}
