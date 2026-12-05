'use client'

import { useState, type ReactNode } from 'react'
import { AlarmClock } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { currentOf, type AnnouncementView } from '@/domain/announcements'
import { formatDay, formatShipmentTime } from '@/lib/format'
import { AnnouncementList } from './announcement-list'

type AnnouncementBoxProps = { items: AnnouncementView[]; today: string; action?: ReactNode; className?: string }

export function AnnouncementBox({ items, today, action, className = '' }: AnnouncementBoxProps) {
  const [open, setOpen] = useState(false)
  const current = currentOf(items, today)
  const latest = current[0]
  const others = current.length > 1 ? ` · ${current.length - 1} pengumuman lain` : ''

  return (
    <aside className={`staff-home-announcement ann-box ${className}`.trim()} aria-label="Pengumuman">
      <AlarmClock className="staff-home-announcement-icon" aria-hidden="true" />
      <div className="staff-home-announcement-copy">
        <strong className="staff-home-announcement-title">Pengumuman</strong>
        {latest ? (
          <>
            <p className="staff-home-announcement-text ann-text">{latest.text}</p>
            <p className="ann-meta">{`Dari ${latest.by} · ${formatShipmentTime(latest.at)} · berlaku sampai ${formatDay(latest.until)}${others}`}</p>
          </>
        ) : (
          <p className="staff-home-announcement-text">Belum ada pengumuman baru.</p>
        )}
      </div>
      {(items.length > 0 || action) && (
        <div className="ann-actions">
          {items.length > 0 && (
            <button type="button" className="ann-link" onClick={() => setOpen(true)}>
              Lihat semua
            </button>
          )}
          {action}
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="op-modal ann-modal">
          <DialogHeader>
            <DialogTitle>Semua pengumuman</DialogTitle>
            <DialogDescription>Pengumuman yang masih berlaku dan yang sudah lewat.</DialogDescription>
          </DialogHeader>
          <AnnouncementList items={items} today={today} />
        </DialogContent>
      </Dialog>
    </aside>
  )
}
