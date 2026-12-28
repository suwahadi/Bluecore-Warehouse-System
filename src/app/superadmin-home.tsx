'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FilePlus2 } from 'lucide-react'
import { AnnouncementWriter } from '@/components/announcements/announcement-writer'
import { AdminRequests } from '@/components/workspace/admin-requests'
import { readStored, writeStored } from '@/components/workspace/data-sheet-logic'
import { PageHeading } from '@/components/workspace/page-heading'
import type { AnnouncementView } from '@/domain/announcements'
import { pendingByProducer, type ReprintView } from '@/domain/po/reprint'
import type { HomeCard } from '@/server/services/superadmin-home-service'
import type { SystemNote } from '@/server/services/system-notes-service'
import { ProducerCard, ProducerVisibility } from './superadmin-home-parts'
import { HIDDEN_KEY, hiddenProducersOf } from './superadmin-home-logic'
import { SystemNotes } from './system-notes'

type SuperadminHomeProps = { cards: HomeCard[]; notes: SystemNote[]; requests: ReprintView[]; announcements: { deletable: AnnouncementView[]; today: string; until: string } }

export function SuperadminHome({ cards, notes, requests, announcements }: SuperadminHomeProps) {
  const [hidden, setHidden] = useState<string[]>([])
  const [requestsOpen, setRequestsOpen] = useState(false)
  const [requestProducer, setRequestProducer] = useState('')
  const pending = pendingByProducer(requests)
  const shown = cards.filter(card => !hidden.includes(card.id))

  useEffect(() => {
    setHidden(hiddenProducersOf(readStored(HIDDEN_KEY)))
  }, [])

  const changeHidden = (next: string[]) => {
    setHidden(next)
    writeStored(HIDDEN_KEY, next)
  }

  const openRequests = (producer: string) => {
    setRequestProducer(producer)
    setRequestsOpen(true)
  }

  return (
    <>
      <PageHeading
        crumbs={[{ label: 'Home' }]}
        title="Beranda"
        description="Ringkasan PO dan stok semua produsen Bluecore."
        actions={
          <>
            <AdminRequests items={requests} open={requestsOpen} onOpenChange={setRequestsOpen} producer={requestProducer} onProducer={setRequestProducer} />
            <AnnouncementWriter role="superadmin" label="Buat pengumuman" className="po-action ann-create" producers={cards} producerName="" deletable={announcements.deletable} today={announcements.today} until={announcements.until} />
            <ProducerVisibility producers={cards} hidden={hidden} onChange={changeHidden} />
            <Link href="/po?buat=1" className="po-action is-primary">
              <FilePlus2 size={17} aria-hidden="true" />
              Buat PO
            </Link>
          </>
        }
      />
      <SystemNotes notes={notes} />
      {cards.length === 0 ? (
        <p className="sa-empty">Belum ada produsen aktif.</p>
      ) : shown.length === 0 ? (
        <p className="sa-empty">Semua produsen disembunyikan. Pilih di Tampilan produsen.</p>
      ) : (
        <div className="sa-cards">
          {shown.map(card => (
            <ProducerCard key={card.id} card={card} pending={pending.get(card.name) ?? 0} onRequests={() => openRequests(card.name)} />
          ))}
        </div>
      )}
    </>
  )
}
