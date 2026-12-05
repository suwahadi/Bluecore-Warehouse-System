import { Trash2 } from 'lucide-react'
import { isCurrent, targetsText, type AnnouncementView } from '@/domain/announcements'
import { formatDay, formatShipmentTime } from '@/lib/format'

type AnnouncementListProps = { items: AnnouncementView[]; today: string; totalProducers?: number; onDelete?: (item: AnnouncementView) => void }

const AUDIENCE_LABEL = { admin: 'Admin', staff: 'Staf' } as const

const targetLabel = (item: AnnouncementView, totalProducers: number): string =>
  `untuk ${AUDIENCE_LABEL[item.audience]} ${item.audience === 'admin' ? targetsText(item.producers, totalProducers) : item.producers.map(producer => producer.name).join(', ')}`

const metaOf = (item: AnnouncementView, today: string, totalProducers: number | undefined): string => {
  const validity = isCurrent(item, today) ? `berlaku sampai ${formatDay(item.until)}` : `sudah lewat (${formatDay(item.until)})`
  const targets = totalProducers === undefined ? '' : ` · ${targetLabel(item, totalProducers)}`
  return `${item.by} · ${formatShipmentTime(item.at)} · ${validity}${targets}`
}

export function AnnouncementList({ items, today, totalProducers, onDelete }: AnnouncementListProps) {
  if (items.length === 0) return <p className="ann-empty">Belum ada pengumuman.</p>
  return (
    <ul className="ann-list">
      {items.map(item => (
        <li key={item.id} className={isCurrent(item, today) ? '' : 'is-expired'}>
          <p>{item.text}</p>
          <small>{metaOf(item, today, totalProducers)}</small>
          {onDelete && (
            <button type="button" className="ann-delete" aria-label={`Hapus pengumuman: ${item.text.slice(0, 40)}`} onClick={() => onDelete(item)}>
              <Trash2 size={15} aria-hidden="true" />
              Hapus
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}
