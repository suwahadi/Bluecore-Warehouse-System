'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { spacedCartonBarcode } from '@/domain/po/barcode'
import { apiSend } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import { formatDateTime } from '@/lib/format'
import type { CartonRow } from '@/server/services/job-records'
import type { PoDetail } from '@/server/services/po-service'
import { ConfirmForm } from '../data/import-review'

type UnpackDialogProps = { detail: PoDetail; carton: CartonRow & { id: string }; total: number; username: string; onClose: () => void; onDone: (next: PoDetail) => void }

export function UnpackDialog({ detail, carton, total, username, onClose, onDone }: UnpackDialogProps) {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const save = async (reason: string) => {
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, `/api/v1/packing/cartons/${carton.id}/unpack`, { reason: reason.trim(), packedAt: carton.packing?.at ?? '' })
    setBusy(false)
    if (result.kind === 'session-lost') return router.replace('/login')
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onDone(result.data.purchaseOrder)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog ob-cancel-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>Batalkan packing</DialogTitle>
          <DialogDescription>{`${detail.number} · Kardus ${carton.index}/${total}. Kardus kembali Siap packing. Rekaman sebelumnya ditandai Dibatalkan.`}</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          <ConfirmForm
            title={`Periksa pembatalan kardus ${carton.index}/${total}`}
            facts={[
              ['Nomor PO', detail.number],
              ['Kode kardus', carton.barcode ? spacedCartonBarcode(carton.barcode) : (carton.code ?? '—')],
              ['Dipacking', carton.packing?.done ? `${carton.packing.by}${carton.packing.at ? `, ${formatDateTime(carton.packing.at)}` : ''}` : '—'],
            ]}
            problems={[]}
            warnings={['Rekaman packing sebelumnya ditandai Dibatalkan.']}
            busy={busy}
            error={error}
            password={password}
            onPassword={setPassword}
            onCancel={onClose}
            onSave={save}
            noteLabel="Alasan pembatalan"
            noteRequired
            passwordLabel="Password Admin"
            cancelLabel="Kembali"
            saveLabel="Batalkan packing"
            username={username}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
