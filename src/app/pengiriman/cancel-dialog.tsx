'use client'

import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { ShipmentRow } from '@/domain/shipping/shipment'
import { apiSend } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'

export const cancelDescription = (row: ShipmentRow): string =>
  row.status === 'terkirim'
    ? `${row.number}. Validasi dibatalkan: kardus yang tercatat Terkirim kembali Siap jalan di surat jalan ini, lalu bisa di-Update ulang atau dibatalkan. File bukti tetap tersimpan.`
    : `${row.number}. Kardus di surat jalan ini kembali ke Selesai packing dan bisa masuk surat jalan baru. Nomor surat jalan tetap tersimpan di riwayat.`

export const cancelReady = (reason: string, password: string): boolean => reason.trim().length >= 3 && password.length > 0

type CancelDialogProps = { row: ShipmentRow; username: string; onClose: () => void; onDone: (message: string) => void; onSessionLost: () => void }

export function CancelDialog({ row, username, onClose, onDone, onSessionLost }: CancelDialogProps) {
  const [reason, setReason] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = cancelReady(reason, password)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || !ready) return
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, `/api/v1/shipments/${row.id}/cancel`, { version: row.version, reason: reason.trim() })
    setBusy(false)
    if (result.kind === 'session-lost') return onSessionLost()
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onDone(result.data.outcome === 'unvalidated' ? `Validasi ${row.number} dibatalkan.` : `${row.number} dibatalkan.`)
  }

  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent className="ds-dialog ob-cancel-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>Batalkan surat jalan</DialogTitle>
          <DialogDescription>{cancelDescription(row)}</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup" disabled={busy}>
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <form className="ob-lots ds-body" autoComplete="off" onSubmit={event => void submit(event)}>
          <input type="text" name="username" autoComplete="username" value={username} readOnly hidden aria-hidden="true" tabIndex={-1} />
          <label>
            Alasan pembatalan
            <input name="alasan-batal" autoComplete="off" autoFocus value={reason} maxLength={300} onChange={event => setReason(event.target.value)} />
          </label>
          <label>
            Password Admin
            <input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          {error && (
            <p role="alert" className="sa-error">
              {error}
            </p>
          )}
          <div className="ds-buttons">
            <button type="button" disabled={busy} onClick={onClose}>
              Kembali
            </button>
            <button type="submit" className="is-danger" disabled={busy || !ready}>
              {busy ? 'Membatalkan…' : 'Batalkan surat jalan'}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
