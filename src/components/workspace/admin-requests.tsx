'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BellRing } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { REPRINT_KIND_LABEL, type ReprintView } from '@/domain/po/reprint'
import { errorMessageOf } from '@/lib/api-client'
import { decideRequest } from '@/lib/reprint-decision'
import { formatDateTime } from '@/lib/format'

export function AdminRequests({ items }: { items: ReprintView[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = items.filter(item => item.status === 'menunggu')

  const decide = async (item: ReprintView, approve: boolean) => {
    setBusy(true)
    setError('')
    const result = await decideRequest(item, approve, notes[item.id] ?? '')
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    router.refresh()
  }

  return (
    <>
      <button type="button" className={`home-requests ${pending.length ? 'is-urgent' : ''}`} onClick={() => setOpen(true)}>
        <BellRing size={18} aria-hidden="true" />
        {pending.length ? `Penting: ${pending.length} pengajuan dari Admin` : 'Tidak ada pengajuan'}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="op-modal home-requests-dialog">
          <DialogHeader>
            <DialogTitle>Pengajuan dari Admin</DialogTitle>
            <DialogDescription>Cetak ulang label dan surat jalan yang menunggu keputusan Superadmin.</DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="op-error-text">
              {error}
            </p>
          )}
          {pending.length === 0 ? (
            <p>Tidak ada pengajuan yang menunggu.</p>
          ) : (
            <ul className="home-request-list">
              {pending.map(item => (
                <li key={item.id}>
                  <strong>{REPRINT_KIND_LABEL[item.kind]}</strong>
                  <span>{item.label}</span>
                  <small>{`${item.producer} · ${item.by} · ${formatDateTime(item.at)}`}</small>
                  <span>{`Alasan: ${item.reason}`}</span>
                  <div className="home-request-actions">
                    <input
                      value={notes[item.id] ?? ''}
                      maxLength={200}
                      autoComplete="off"
                      placeholder="Alasan bila ditolak"
                      aria-label={`Alasan penolakan ${item.label}`}
                      onChange={event => setNotes(current => ({ ...current, [item.id]: event.target.value }))}
                    />
                    <button type="button" className="is-primary" disabled={busy} onClick={() => void decide(item, true)}>
                      Setujui
                    </button>
                    <button type="button" disabled={busy || (notes[item.id] ?? '').trim().length < 3} onClick={() => void decide(item, false)}>
                      Tolak
                    </button>
                    {item.poId && (
                      <button type="button" onClick={() => router.push(`/po?buka=${item.poId}`)}>
                        Buka
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
