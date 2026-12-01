'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiSend } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import type { PoDetail } from '@/server/services/po-service'
import { ConfirmForm } from '../data/import-review'

type PoDeleteDialogProps = { detail: PoDetail; onClose: () => void; onDeleted: () => void }

export function PoDeleteDialog({ detail, onClose, onDeleted }: PoDeleteDialogProps) {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const problems = detail.lockState === 'printed' ? ['Label kardus PO ini sudah dicetak. PO tidak bisa dihapus.'] : []
  const warnings = [
    ...(detail.lockState === 'prepared' ? ['Tanggal produksi (BN dan ED) yang diisi admin produsen ikut tidak dipakai.'] : []),
    ...(detail.origin === 'file' ? ['PO ini dari file Master PO. Impor berikutnya memunculkannya lagi; hapus juga di file.'] : []),
  ]

  const save = async (reason: string) => {
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, `/api/v1/purchase-orders/${detail.id}`, { reason: reason.trim() }, 'DELETE')
    setBusy(false)
    if (result.kind === 'session-lost') return router.replace('/login')
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onDeleted()
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>Hapus PO</DialogTitle>
          <DialogDescription>PO hilang dari daftar semua akun. Alasan dan password wajib.</DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          <ConfirmForm
            title={`Periksa penghapusan ${detail.number}`}
            facts={[
              ['Nomor PO', detail.number],
              ['Produk', `${detail.product} ${detail.variant}`],
              ['Qty', `${detail.qty.toLocaleString('id-ID')} pcs`],
              ['Bisa dikembalikan', 'Ya, lewat Pulihkan versi di Hubungkan Data'],
            ]}
            problems={problems}
            warnings={warnings}
            busy={busy}
            error={error}
            password={password}
            onPassword={setPassword}
            onCancel={onClose}
            onSave={save}
            noteLabel="Alasan (wajib)"
            noteRequired
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
