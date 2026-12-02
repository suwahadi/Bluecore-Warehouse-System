'use client'

import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { REPRINT_STATUS_LABEL, type ReprintView } from '@/domain/po/reprint'
import { errorMessageOf } from '@/lib/api-client'
import { decideRequest } from '@/lib/reprint-decision'
import { formatDateTime } from '@/lib/format'

type ReprintRequestListProps = { items: ReprintView[]; title: string; superadmin: boolean; onDecided: () => void; onSessionLost: () => void }

export function ReprintRequestList({ items, title, superadmin, onDecided, onSessionLost }: ReprintRequestListProps) {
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
      <h3>
        <RotateCcw size={18} aria-hidden="true" />
        {title}
      </h3>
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
              <tr key={item.id} className={item.usable ? 'is-reprint-ok' : undefined}>
                <th scope="row">
                  {item.label}
                  {item.usable && <small className="po-tag-reprint">Pengajuan diterima</small>}
                </th>
                <td>{item.reason}</td>
                <td>
                  {item.by}
                  <small>{formatDateTime(item.at)}</small>
                </td>
                <td>
                  {REPRINT_STATUS_LABEL[item.status]}
                  {item.decidedAt && <small>{[item.decidedBy, formatDateTime(item.decidedAt), item.note].filter(Boolean).join(' · ')}</small>}
                </td>
                {superadmin && (
                  <td>
                    {item.status === 'menunggu' && (
                      <div className="ds-buttons">
                        <input
                          value={notes[item.id] ?? ''}
                          maxLength={200}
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
