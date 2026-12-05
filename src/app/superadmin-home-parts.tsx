'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Eye, EyeOff, Package } from 'lucide-react'
import { formatCount, formatDeliveryTime } from '@/lib/format'
import type { HomeCard } from '@/server/services/superadmin-home-service'
import { visibilityLabel } from './superadmin-home-logic'

type ProducerCardProps = { card: HomeCard; pending: number; onRequests: () => void }

export function ProducerCard({ card, pending, onRequests }: ProducerCardProps) {
  return (
    <article className="sa-card">
      {pending > 0 && (
        <button type="button" className="req-card-badge" aria-label={`${pending} pengajuan dari Admin ${card.name}`} onClick={onRequests}>
          {pending}
        </button>
      )}
      <header>
        <span className="sa-symbol" aria-hidden="true">
          <Package size={22} />
        </span>
        <div>
          <h2>{card.name}</h2>
          <p>{`${formatCount(card.poCount)} PO · ${formatCount(card.admins)} admin · ${formatCount(card.staff)} staf aktif`}</p>
        </div>
      </header>
      <dl>
        <div>
          <dt>Produk dari PO</dt>
          <dd>{formatCount(card.products)}</dd>
        </div>
        <div>
          <dt>Dipesan (pcs)</dt>
          <dd>{formatCount(card.ordered)}</dd>
        </div>
        <div>
          <dt>Kardus selesai</dt>
          <dd>{`${formatCount(card.cartonsDone)} / ${formatCount(card.cartonsTotal)}`}</dd>
        </div>
        <div>
          <dt>Kardus terkirim</dt>
          <dd>{formatCount(card.cartonsShipped)}</dd>
        </div>
      </dl>
      <footer>
        <span>{`Terakhir dipacking: ${card.lastPacked ? formatDeliveryTime(card.lastPacked) : 'Belum ada'}`}</span>
        {card.poCount > 0 ? (
          <Link href={`/produsen?produsen=${card.id}`}>
            Lihat stok
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <span className="sa-no-po">Belum ada PO</span>
        )}
      </footer>
    </article>
  )
}

type ProducerVisibilityProps = { producers: ReadonlyArray<{ id: string; name: string }>; hidden: string[]; onChange: (hidden: string[]) => void }

export function ProducerVisibility({ producers, hidden, onChange }: ProducerVisibilityProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const ids = producers.map(producer => producer.id)
  const label = visibilityLabel(ids, hidden)
  const Icon = label === 'Tampilan produsen' ? Eye : EyeOff

  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div className="sa-visibility" ref={root}>
      <button type="button" className="po-action" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <Icon size={17} aria-hidden="true" />
        {label}
      </button>
      {open && (
        <fieldset className="po-columns-menu">
          <legend>Produsen yang tampil</legend>
          {producers.map(producer => {
            const visible = !hidden.includes(producer.id)
            return (
              <label key={producer.id}>
                <input type="checkbox" checked={visible} onChange={() => onChange(visible ? [...hidden, producer.id] : hidden.filter(id => id !== producer.id))} />
                {producer.name}
              </label>
            )
          })}
          <div>
            <button type="button" onClick={() => onChange([])}>
              Tampilkan semua
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Tutup
            </button>
          </div>
        </fieldset>
      )}
    </div>
  )
}
