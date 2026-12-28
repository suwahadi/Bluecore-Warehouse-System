'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, CircleX, RotateCcw, Truck, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { shortDate } from '@/domain/po/lots'
import { issueName } from '@/domain/po/number'
import { apiGet, errorMessageOf } from '@/lib/api-client'
import { formatDateTime, formatDay } from '@/lib/format'
import type { StoredPoDetail } from '@/server/services/stored-po-service'
import { CartonTable } from '../carton-table'

type RejectableDetail = StoredPoDetail & { poId: string }

const isRejectable = (detail: StoredPoDetail): detail is RejectableDetail => detail.kind === 'selesai' && detail.poId !== null

const factsOf = (detail: StoredPoDetail): Array<[string, string]> => [
  ['Produk', `${detail.product} ${detail.variant}`],
  ['Qty', `${detail.qty.toLocaleString('id-ID')} pcs`],
  ['Total kardus', detail.total.toLocaleString('id-ID')],
  ['Terbit dan deadline', `${formatDay(detail.issued)} · ${formatDay(detail.deadline)}`],
]

export function StoredDetailBody({ detail, onReject }: { detail: StoredPoDetail; onReject?: (detail: RejectableDetail) => void }) {
  const { rejected } = detail
  return (
    <>
      {onReject && isRejectable(detail) && (
        <div className="ds-buttons">
          <button type="button" className="is-danger" onClick={() => onReject(detail)}>
            <RotateCcw size={17} aria-hidden="true" />
            Reject PO
          </button>
        </div>
      )}
      {rejected && (
        <div className="ob-notice po-rejected">
          <CircleX size={18} aria-hidden="true" />
          <span>
            <strong>{`Alasan reject: ${rejected.reason}`}</strong>
            <small>{`${rejected.by} · ${formatDateTime(rejected.at)}`}</small>
          </span>
        </div>
      )}
      <dl className="ob-cards ob-numbers">
        {factsOf(detail).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {detail.cartons.length === 0 && detail.lots.length === 0 ? (
        <p className="ds-hint">PO ini di-reject sebelum diproses.</p>
      ) : (
        <>
          <section>
            <h3>
              <CalendarDays size={18} aria-hidden="true" />
              BN dan ED
            </h3>
            <p>{detail.lots.map(lot => `${lot.bn}, ED ${shortDate(lot.ed)} (kardus ${lot.from}–${lot.to})`).join('; ')}</p>
          </section>
          <section>
            <h3>
              <Truck size={18} aria-hidden="true" />
              Surat jalan
            </h3>
            <p>{detail.shipments.join(', ') || 'Belum ada surat jalan.'}</p>
          </section>
          <CartonTable cartons={detail.cartons} perBox={detail.perBox} recordings />
        </>
      )}
    </>
  )
}

type StoredDetailDialogProps = { id: string; onClose: () => void; onReject?: (detail: RejectableDetail) => void }

const subtitleOf = (detail: StoredPoDetail): string =>
  detail.kind === 'reject' ? `${detail.producer.name} · Reject · ${issueName(detail.issue)}` : `${detail.producer.name} · Selesai ${formatDateTime(detail.closedAt)}${detail.issue > 1 ? ` · ${issueName(detail.issue)}` : ''}`

export function StoredDetailDialog({ id, onClose, onReject }: StoredDetailDialogProps) {
  const router = useRouter()
  const [detail, setDetail] = useState<StoredPoDetail | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    apiGet(`/api/v1/stored-purchase-orders/${id}`).then(result => {
      if (!active) return
      if (result.status === 401) return router.replace('/login')
      if (!result.ok) return setError(errorMessageOf(result))
      setDetail(result.data.storedPurchaseOrder)
    })
    return () => {
      active = false
    }
  }, [id, router])

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog ob-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>{detail?.number ?? 'PO Tersimpan'}</DialogTitle>
          <DialogDescription>{detail ? subtitleOf(detail) : 'Memuat PO…'}</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          {error && (
            <p role="alert" className="sa-error ob-flush">
              {error}
            </p>
          )}
          {detail && <StoredDetailBody detail={detail} onReject={onReject} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}
