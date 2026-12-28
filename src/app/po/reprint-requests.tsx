'use client'

import { useState, type ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { reprintStatusText, type ReprintView } from '@/domain/po/reprint'
import { errorMessageOf } from '@/lib/api-client'
import { decideRequest } from '@/lib/reprint-decision'
import { formatDateTime } from '@/lib/format'

type ReprintRequestListProps<T extends ReprintView> = { items: T[]; title?: string; superadmin: boolean; action?: (item: T) => ReactNode; onOpen?: (poId: string) => void; onDecided: () => void; onSessionLost: () => void }

const isApproved = (item: ReprintView): boolean => item.status === 'disetujui' || item.status === 'sebagian'

function RequestLabel({ item, onOpen }: { item: ReprintView; onOpen?: (poId: string) => void }) {
  const { poId } = item
  if (!onOpen || !poId || item.kind === 'sj') return item.label
  return (
    <button type="button" className="po-open" onClick={() => onOpen(poId)}>
      {item.label}
    </button>
  )
}

export function ReprintRequestList<T extends ReprintView>({ items, title, superadmin, action, onOpen, onDecided, onSessionLost }: ReprintRequestListProps<T>) {
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (items.length === 0) return null

  const decide = async (item: ReprintView, approve: boolean) => {
    setBusy(true)
    setError('')
    const result = await decideRequest(item, approve, notes[item.id] ?? '')
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (!result.ok) return setError(errorMessageOf(result))
    onDecided()
  }

  return (
    <section className="reprint-list">
      {title && (
        <h3>
          <RotateCcw size={18} aria-hidden="true" />
          {title}
        </h3>
      )}
      {error && (
        <p role="alert" className="sa-error">
          {error}
        </p>
      )}
      <div className="ds-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Untuk</th>
              <th scope="col">Alasan Admin</th>
              <th scope="col">Diajukan</th>
              <th scope="col">Status</th>
              {superadmin && <th scope="col">Keputusan</th>}
            </tr>
          </thead>
          <tbody>
            {items.map(item => (
              <tr key={item.id} className={isApproved(item) ? 'is-reprint-ok' : undefined}>
                <th scope="row">
                  <RequestLabel item={item} onOpen={onOpen} />
                  {item.status === 'disetujui' && <small className="po-tag-reprint">Pengajuan diterima</small>}
                </th>
                <td>{item.reason}</td>
                <td>
                  {item.by}
                  <small>{formatDateTime(item.at)}</small>
                </td>
                <td>
                  {reprintStatusText(item)}
                  {item.decidedAt && <small>{[item.decidedBy, formatDateTime(item.decidedAt), item.note].filter(Boolean).join(' · ')}</small>}
                  {action?.(item)}
                </td>
                {superadmin && (
                  <td>
                    {item.status === 'menunggu' && (
                      <div className="ds-buttons">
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
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
