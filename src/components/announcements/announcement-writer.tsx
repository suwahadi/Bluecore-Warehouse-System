'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Megaphone, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/workspace/toast'
import { ANNOUNCEMENT_MAX, ANNOUNCEMENT_MAX_DAYS, announcementError, latestUntil, type AnnouncementView } from '@/domain/announcements'
import { errorMessageOf } from '@/lib/api-client'
import { removeAnnouncement, sendAnnouncement } from '@/lib/announcements'
import { AnnouncementList } from './announcement-list'

type WriterProps = {
  role: 'superadmin' | 'admin'
  producers: ReadonlyArray<{ id: string; name: string }>
  producerName: string
  deletable: AnnouncementView[]
  today: string
  until: string
}

type AnnouncementWriterProps = WriterProps & { label: string; className: string }

export function AnnouncementWriter({ label, className, ...props }: AnnouncementWriterProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Megaphone size={17} aria-hidden="true" />
        {label}
      </button>
      {open && <WriterDialog {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function WriterDialog({ role, producers, producerName, deletable, today, until: initialUntil, onClose }: WriterProps & { onClose: () => void }) {
  const router = useRouter()
  const notify = useToast()
  const [text, setText] = useState('')
  const [until, setUntil] = useState(initialUntil)
  const [targets, setTargets] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const superadmin = role === 'superadmin'
  const everyProducer = producers.length > 0 && targets.length === producers.length

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const message = announcementError({ text, until, producerCount: superadmin ? targets.length : 1 }, today)
    if (message) return setError(message)
    setBusy(true)
    setError('')
    const result = await sendAnnouncement(superadmin ? { text, until, producerIds: targets } : { text, until })
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    setText('')
    setUntil(initialUntil)
    setTargets([])
    notify('Pengumuman dikirim.')
    router.refresh()
  }

  const remove = async (item: AnnouncementView) => {
    setBusy(true)
    setError('')
    const result = await removeAnnouncement(item.id)
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    notify('Pengumuman dihapus.')
    router.refresh()
  }

  const toggle = (id: string, checked: boolean) => setTargets(current => (checked ? [...current, id] : current.filter(item => item !== id)))

  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent className="op-modal ann-modal">
        <DialogHeader>
          <DialogTitle>{superadmin ? 'Buat pengumuman untuk Admin' : 'Tulis pengumuman untuk Staf'}</DialogTitle>
          <DialogDescription>{superadmin ? 'Pengumuman tampil di Dashboard Admin produsen yang dipilih.' : `Pengumuman tampil di Beranda Staf ${producerName}.`}</DialogDescription>
        </DialogHeader>
        <form className="op-form ann-form" onSubmit={submit}>
          {superadmin && (
            <fieldset className="ann-targets">
              <legend>Untuk produsen</legend>
              <label className="ann-check">
                <input type="checkbox" checked={everyProducer} onChange={event => setTargets(event.target.checked ? producers.map(producer => producer.id) : [])} />
                Semua produsen
              </label>
              {producers.map(producer => (
                <label key={producer.id} className="ann-check">
                  <input type="checkbox" checked={targets.includes(producer.id)} onChange={event => toggle(producer.id, event.target.checked)} />
                  {producer.name}
                </label>
              ))}
            </fieldset>
          )}
          <label>
            Isi pengumuman <small>{`(${text.trim().length}/${ANNOUNCEMENT_MAX})`}</small>
            <textarea
              rows={3}
              maxLength={ANNOUNCEMENT_MAX + 50}
              value={text}
              onChange={event => setText(event.target.value)}
              placeholder={superadmin ? 'mis. Kardus XL baru datang Senin. Cetak label kardus mulai Senin.' : 'mis. Shift pagi mulai 07.00. Cek kamera sebelum packing.'}
            />
          </label>
          <label>
            Berlaku sampai <small>(bawaan 7 hari, paling lama {ANNOUNCEMENT_MAX_DAYS} hari; hilang otomatis setelah lewat)</small>
            <input type="date" min={today} max={latestUntil(today)} value={until} onChange={event => setUntil(event.target.value)} aria-label="Berlaku sampai" />
          </label>
          {error && (
            <p role="alert" className="op-error-text">
              {error}
            </p>
          )}
          <div className="op-modal-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Tutup
            </Button>
            <Button type="submit" disabled={busy}>
              <Send size={16} aria-hidden="true" />
              Kirim pengumuman
            </Button>
          </div>
        </form>
        {deletable.length > 0 && (
          <section className="ann-mine">
            <h3>{superadmin ? 'Semua pengumuman' : 'Pengumuman Anda'}</h3>
            <AnnouncementList items={deletable} today={today} onDelete={remove} {...(superadmin ? { totalProducers: producers.length } : {})} />
          </section>
        )}
      </DialogContent>
    </Dialog>
  )
}
