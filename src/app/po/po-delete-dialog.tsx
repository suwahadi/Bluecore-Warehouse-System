'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import type { PoDetail } from '@/server/services/po-service'
import { ConfirmForm } from '../data/import-review'

type PoDeleteFormProps = { detail: PoDetail; onClose: () => void; onDeleted: () => void; onSessionLost: () => void }

const factsOf = (detail: PoDetail): Array<[string, string]> => [
  ['Nomor PO', detail.number],
  ['Produk', `${detail.product} ${detail.variant}`],
  ['Qty', `${detail.qty.toLocaleString('id-ID')} pcs`],
  ['Bisa dikembalikan', 'Ya, lewat Pulihkan versi di Impor Data'],
]

const warningsOf = (detail: PoDetail): string[] => [
  ...(detail.lockState === 'prepared' ? ['Tanggal produksi (BN dan ED) yang diisi Admin produsen ikut tidak dipakai.'] : []),
  ...(detail.lockState === 'printed' ? ['Label yang sudah dicetak tidak berlaku lagi. Kardus, video, dan riwayat cetaknya tetap disimpan untuk pemeriksaan.'] : []),
  ...(detail.issue > 1 ? ['Terbitan lama yang sudah di-reject tetap ada di PO Tersimpan.'] : []),
  ...(detail.origin === 'file' ? ['PO ini dari file Master PO. Impor berikutnya menanyakan dulu sebelum menambahkannya lagi.'] : []),
]

export function PoDeleteForm({ detail, onClose, onDeleted, onSessionLost }: PoDeleteFormProps) {
  const [guarded, setGuarded] = useState(detail.lockState !== 'none' || detail.issue > 1)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const path = `/api/v1/purchase-orders/${detail.id}`

  const removeUntouched = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const result = await apiSend(path, 'DELETE', { issue: detail.issue })
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (result.ok) return onDeleted()
    if (!result.data?.error?.fields?.reason) return setError(errorMessageOf(result))
    setGuarded(true)
    setError('PO ini baru saja diproses Admin produsen. Isi alasan dan password untuk menghapusnya.')
  }

  const removeProcessed = async (reason: string) => {
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, path, { issue: detail.issue, reason: reason.trim() }, 'DELETE')
    setBusy(false)
    if (result.kind === 'session-lost') return onSessionLost()
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onDeleted()
  }

  if (guarded)
    return (
      <ConfirmForm
        title={`Hapus ${detail.number}?`}
        facts={factsOf(detail)}
        problems={[]}
        warnings={warningsOf(detail)}
        busy={busy}
        error={error}
        password={password}
        onPassword={setPassword}
        onCancel={onClose}
        onSave={reason => void removeProcessed(reason)}
        noteLabel="Alasan (wajib)"
        noteRequired
        saveLabel="Hapus PO"
      />
    )

  return (
    <form className="ds-confirm" onSubmit={event => void removeUntouched(event)}>
      <h3>{`Hapus ${detail.number}?`}</h3>
      {error && (
        <p role="alert" className="op-error-text">
          {error}
        </p>
      )}
      <div className="ds-buttons">
        <button type="button" onClick={onClose}>
          Batal
        </button>
        <button type="submit" className="is-reject" disabled={busy}>
          <Trash2 size={17} aria-hidden="true" />
          {busy ? 'Menghapus…' : 'Hapus PO'}
        </button>
      </div>
    </form>
  )
}

export function PoDeleteDialog({ detail, onClose, onDeleted }: Omit<PoDeleteFormProps, 'onSessionLost'>) {
  const router = useRouter()
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog po-delete-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>Hapus PO</DialogTitle>
          <DialogDescription>PO hilang dari daftar semua akun.</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          <PoDeleteForm detail={detail} onClose={onClose} onDeleted={onDeleted} onSessionLost={() => router.replace('/login')} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
