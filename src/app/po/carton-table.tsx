'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { PackageCheck, Video } from 'lucide-react'
import { spacedCartonBarcode } from '@/domain/po/barcode'
import { cartonTone } from '@/domain/po/status'
import { formatDateTime } from '@/lib/format'
import type { CartonPacking, CartonRow } from '@/server/services/job-records'
import { packingNote } from './packing-note'

type CartonTableProps = { cartons: CartonRow[]; perBox: number | null; busy?: boolean; recordings?: boolean; controls?: ReactNode; onUnpack?: (carton: CartonRow & { id: string }) => void }

export function RequestForm({ label, busy, onCancel, onSubmit }: { label: string; busy: boolean; onCancel: () => void; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const ready = reason.trim().length >= 3
  return (
    <form
      className="ob-reason"
      onSubmit={event => {
        event.preventDefault()
        if (ready && !busy) onSubmit(reason.trim())
      }}
    >
      <label>
        {label}
        <input autoFocus name="alasan" autoComplete="off" value={reason} maxLength={120} placeholder="Alasan" onChange={event => setReason(event.target.value)} />
      </label>
      <div className="ds-buttons">
        <button type="button" onClick={onCancel}>
          Batal
        </button>
        <button type="submit" className="is-primary" disabled={busy || !ready}>
          {busy ? 'Mengirim…' : 'Ajukan ke Superadmin'}
        </button>
      </div>
    </form>
  )
}

export function PackingCell({ packing }: { packing: CartonPacking | null }) {
  if (!packing?.done) return packing?.by ?? '—'
  const note = packingNote(packing, formatDateTime)
  return (
    <>
      {packing.by}
      <small>{note.line}</small>
      {note.warn && (
        <b className="ob-weight-warn" title={note.warn.title}>
          {note.warn.text}
        </b>
      )}
      {note.manual && (
        <b className="ob-weight-manual" title={note.manual.title}>
          Berat ditulis manual
        </b>
      )}
    </>
  )
}

export function CartonTable({ cartons, perBox, busy = false, recordings = false, controls, onUnpack }: CartonTableProps) {
  return (
    <section>
      <h3>
        <PackageCheck size={18} aria-hidden="true" />
        Kardus ({cartons.length})
      </h3>
      {controls}
      <div className="ds-scroll ob-cartons" tabIndex={0} role="region" aria-label="Daftar kardus">
        <table>
          <thead>
            <tr>
              <th scope="col">Kardus</th>
              <th scope="col">Kode kardus</th>
              <th scope="col">Isi</th>
              <th scope="col">BN</th>
              <th scope="col">Cetak</th>
              <th scope="col">Packing</th>
              <th scope="col">Status</th>
              {recordings && <th scope="col">Video</th>}
              {onUnpack && <th scope="col">Aksi</th>}
            </tr>
          </thead>
          <tbody>
            {cartons.map(carton => (
              <tr key={carton.index}>
                <th scope="row">{`Kardus ${carton.index}/${cartons.length}`}</th>
                <td>
                  <code className="ob-code" title={`ID internal ${carton.code ?? ''}`}>
                    {carton.barcode ? spacedCartonBarcode(carton.barcode) : carton.code}
                  </code>
                </td>
                <td>
                  {carton.qty}
                  {perBox !== null && carton.qty < perBox && <small>tidak penuh</small>}
                </td>
                <td>
                  <code>{carton.bn}</code>
                </td>
                <td>
                  {carton.print ? (
                    <>
                      {formatDateTime(carton.print.at)}
                      <small>
                        {carton.print.by}
                        {carton.print.count > 1 && `, ${carton.print.count}×: ${carton.print.reason ?? ''}`}
                      </small>
                    </>
                  ) : (
                    'Belum'
                  )}
                </td>
                <td>
                  <PackingCell packing={carton.packing} />
                  {carton.cancellations.map(item => (
                    <small key={item.at}>{`Dibatalkan ${formatDateTime(item.at)} · ${item.by} · ${item.reason}`}</small>
                  ))}
                </td>
                <td>
                  {carton.status ? (
                    <span className="resi-cell">
                      <span className={`resi-status tone-${cartonTone(carton.status)}`}>{carton.status}</span>
                      {carton.shipment && <small>{carton.shipment}</small>}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                {recordings && (
                  <td>
                    {carton.packing?.done && carton.code && (
                      <Link className="carton-video" href={`/videos?resi=${encodeURIComponent(carton.code)}`} aria-label={`Rekaman kardus ${carton.index}`} title="Lihat rekaman">
                        <Video size={18} aria-hidden="true" />
                      </Link>
                    )}
                  </td>
                )}
                {onUnpack && (
                  <td>
                    <div className="ds-buttons">
                      {carton.status === 'Selesai packing' && carton.id && (
                        <button type="button" disabled={busy} onClick={() => onUnpack({ ...carton, id: carton.id ?? '' })}>
                          Batalkan packing
                        </button>
                      )}
                    </div>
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
