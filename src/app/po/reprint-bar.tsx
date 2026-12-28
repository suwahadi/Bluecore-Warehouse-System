'use client'

import { useEffect, useState } from 'react'
import { Eye, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { reprintSummary, type ReprintView } from '@/domain/po/reprint'
import type { Role } from '@/domain/roles'
import { ReprintRequestList } from './reprint-requests'

const REFRESH_MS = 30_000

type ReprintBarProps = { items: ReprintView[]; role: Role; onOpen: (poId: string) => void; onRefresh: () => void; onSessionLost: () => void }

export function ReprintBar({ items, role, onOpen, onRefresh, onSessionLost }: ReprintBarProps) {
  const [open, setOpen] = useState(false)
  const superadmin = role === 'superadmin'
  const summary = reprintSummary(items, role)
  const waiting = !superadmin && items.some(item => item.status === 'menunggu')

  useEffect(() => {
    if (!waiting) return
    const refresh = (): void => {
      if (document.visibilityState === 'visible') onRefresh()
    }
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [waiting, onRefresh])

  return (
    <>
      {summary && (
        <section className="reprint-bar" aria-label="Permintaan cetak ulang">
          <strong>
            Permintaan cetak ulang <span className="po-bubble">{summary.count}</span>
          </strong>
          <span className="reprint-bar-text">{summary.text}</span>
          <button type="button" className="po-action is-small" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <Eye size={16} aria-hidden="true" />
            Lihat
          </button>
        </section>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="ds-dialog" showCloseButton={false} aria-describedby={undefined} onInteractOutside={event => event.preventDefault()}>
          <DialogHeader className="ds-head">
            <DialogTitle>Permintaan cetak ulang</DialogTitle>
            <DialogClose className="ds-close" aria-label="Tutup">
              <X size={20} aria-hidden="true" />
            </DialogClose>
          </DialogHeader>
          <div className="ds-body">
            {items.length === 0 && <p className="ds-hint">Belum ada permintaan cetak ulang.</p>}
            <ReprintRequestList
              items={items}
              superadmin={superadmin}
              onOpen={poId => {
                setOpen(false)
                onOpen(poId)
              }}
              onDecided={onRefresh}
              onSessionLost={onSessionLost}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
