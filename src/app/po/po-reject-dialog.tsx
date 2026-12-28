'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { RotateCcw, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cartonTotals } from '@/domain/po/cartons'
import { issueName } from '@/domain/po/number'
import type { ProductOption, RejectInput } from '@/domain/po/order-form'
import { perBoxTitle } from '@/domain/po/product-options'
import { apiSend } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import type { PoFormOptions, PoListItem } from '@/server/services/po-service'
import { digitsOnly, jakartaToday, vendorOptions } from './po-form-logic'

export type RejectSubject = { poId: string; producer: { id: string }; number: string; issue: number; ean13: string | null; product: string; variant: string; qty: number }

type RejectChoice = { ean13: string; qty: number }

type RejectFields = RejectChoice & { reason: string; issued: string; deadline: string }

type RejectFormProps = { subject: RejectSubject; options: PoFormOptions; today: string; onClose: () => void; onRejected: (item: PoListItem) => void; onSessionLost: () => void }

export const rejectPreview = (products: ProductOption[], choice: RejectChoice): { perBox: number; total: number } | null => {
  const perBox = products.find(product => product.ean13 === choice.ean13)?.perBox
  return perBox && choice.qty > 0 ? { perBox, total: cartonTotals(choice.qty, perBox).total } : null
}

export const rejectBody = (subject: RejectSubject, fields: RejectFields): RejectInput & { issue: number } => ({
  issue: subject.issue,
  reason: fields.reason.trim(),
  issued: fields.issued,
  deadline: fields.deadline,
  product: fields.ean13 === (subject.ean13 ?? '') && fields.qty === subject.qty ? null : { ean13: fields.ean13, qty: fields.qty },
})

export function RejectForm({ subject, options, today, onClose, onRejected, onSessionLost }: RejectFormProps) {
  const [fields, setFields] = useState<RejectFields>({ reason: '', issued: today, deadline: '', ean13: subject.ean13 ?? '', qty: subject.qty })
  const [open, setOpen] = useState({ product: false, qty: false })
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const products = vendorOptions(options, subject.producer.id, subject.ean13)
  const preview = rejectPreview(products, fields)
  const ready = fields.reason.trim().length >= 3 && fields.issued !== '' && fields.deadline !== '' && password !== ''
  const update = (change: Partial<RejectFields>) => setFields(current => ({ ...current, ...change }))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, `/api/v1/purchase-orders/${subject.poId}/reject`, rejectBody(subject, fields))
    setBusy(false)
    if (result.kind === 'session-lost') return onSessionLost()
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onRejected(result.data.purchaseOrder)
  }

  return (
    <form className="ob-lots po-create po-reject" onSubmit={event => void submit(event)} noValidate>
      <label className="po-create-wide">
        Alasan reject (wajib)
        <input name="alasan-reject" autoFocus autoComplete="off" value={fields.reason} maxLength={200} placeholder="Botol bocor" onChange={event => update({ reason: event.target.value })} />
      </label>
      <label>
        Tanggal terbit baru
        <input type="date" required value={fields.issued} onChange={event => update({ issued: event.target.value })} />
      </label>
      <label>
        Deadline baru
        <input type="date" required min={fields.issued || undefined} value={fields.deadline} onChange={event => update({ deadline: event.target.value })} />
      </label>
      <div className="po-reject-field">
        <label htmlFor="reject-produk">Produk</label>
        {open.product ? (
          <select id="reject-produk" autoFocus value={fields.ean13} onChange={event => update({ ean13: event.target.value })}>
            <option value="">Pilih produk</option>
            {products.map(product => (
              <option key={product.ean13} value={product.ean13} disabled={product.disabledReason !== null}>
                {product.label}
              </option>
            ))}
          </select>
        ) : (
          <span className="po-reject-locked">
            <input id="reject-produk" readOnly value={`${subject.product} ${subject.variant}`} />
            <button type="button" aria-label="Ubah produk" onClick={() => setOpen(current => ({ ...current, product: true }))}>
              Ubah
            </button>
          </span>
        )}
      </div>
      <div className="po-reject-field">
        <label htmlFor="reject-qty">Qty (pcs)</label>
        {open.qty ? (
          <input id="reject-qty" autoFocus inputMode="numeric" autoComplete="off" value={fields.qty || ''} placeholder="0" onChange={event => update({ qty: Number(digitsOnly(event.target.value) || 0) })} />
        ) : (
          <span className="po-reject-locked">
            <input id="reject-qty" readOnly value={fields.qty} />
            <button type="button" aria-label="Ubah qty" onClick={() => setOpen(current => ({ ...current, qty: true }))}>
              Ubah
            </button>
          </span>
        )}
      </div>
      <dl className="obk-facts po-create-wide">
        <div>
          <dt>{perBoxTitle(products.find(product => product.ean13 === fields.ean13)?.box ?? null)}</dt>
          <dd>{preview ? preview.perBox : '—'}</dd>
        </div>
        <div>
          <dt>Total kardus</dt>
          <dd>{preview ? preview.total.toLocaleString('id-ID') : '—'}</dd>
        </div>
      </dl>
      <label className="po-create-wide">
        Password
        <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
      </label>
      <p className="ds-hint po-create-wide">{`Nomor PO tetap sama. PO baru ditandai "${issueName(subject.issue + 1)}".`}</p>
      {error && (
        <p role="alert" className="op-error-text po-create-wide">
          {error}
        </p>
      )}
      <div className="ds-buttons is-split po-create-wide">
        <button type="button" onClick={onClose}>
          <X size={17} aria-hidden="true" />
          Batal
        </button>
        <button type="submit" className="is-reject" disabled={busy || !ready}>
          <RotateCcw size={17} aria-hidden="true" />
          {busy ? 'Memproses…' : 'Reject dan mulai ulang PO'}
        </button>
      </div>
    </form>
  )
}

export function PoRejectDialog({ subject, options, onClose, onRejected }: Pick<RejectFormProps, 'subject' | 'options' | 'onClose' | 'onRejected'>) {
  const router = useRouter()
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog po-reject-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>{`Reject ${subject.number}`}</DialogTitle>
          <DialogDescription>PO dimulai lagi dari awal. Data lama masuk PO Tersimpan, dan stiker lama tidak berlaku lagi.</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          <RejectForm subject={subject} options={options} today={jakartaToday()} onClose={onClose} onRejected={onRejected} onSessionLost={() => router.replace('/login')} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
