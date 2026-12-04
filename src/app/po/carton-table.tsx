'use client'

import { useState, type ReactNode } from 'react'
import { PackageCheck, RotateCcw } from 'lucide-react'
import { spacedCartonBarcode } from '@/domain/po/barcode'
import { formatDateTime } from '@/lib/format'
import type { CartonPacking, CartonRow, PoDetail } from '@/server/services/po-service'
import { packingNote } from './packing-note'

type CartonTableProps = { detail: PoDetail; admin: boolean; busy: boolean; controls?: ReactNode; onReprint: (index: number, requestId: string) => void; onRequest: (index: number, reason: string) => void; onUnpack: (carton: CartonRow & { id: string }) => void }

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

function PackingCell({ packing }: { packing: CartonPacking }) {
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

function ReprintAction({ carton, askable, detail, busy, onReprint, onAsk }: { carton: number; askable: boolean; detail: PoDetail; busy: boolean; onReprint: (index: number, requestId: string) => void; onAsk: (index: number) => void }) {
  const request = detail.reprints.find(item => item.kind === 'label' && item.index === carton && (item.status === 'menunggu' || item.status === 'disetujui'))
  if (request?.status === 'disetujui') {
    return (
      <button type="button" className="is-primary" disabled={busy} aria-label={`Cetak ulang kardus ${carton}`} onClick={() => onReprint(carton, request.id)}>
        Cetak ulang
      </button>
    )
  }
  if (!askable) return null
  if (request?.status === 'menunggu') return <small>Menunggu Superadmin</small>
  return (
    <button type="button" disabled={busy} aria-label={`Ajukan cetak ulang kardus ${carton}`} title="Ajukan cetak ulang ke Superadmin" onClick={() => onAsk(carton)}>
      <RotateCcw size={17} />
    </button>
  )
}

export function CartonTable({ detail, admin, busy, controls, onReprint, onRequest, onUnpack }: CartonTableProps) {
  const [requesting, setRequesting] = useState<number | null>(null)
  const cartons = detail.job?.cartons ?? []
  return (
    <section>
      <h3>
        <PackageCheck size={18} aria-hidden="true" />
        Kardus ({cartons.length})
      </h3>
      {controls}
      {requesting !== null && (
        <RequestForm
          label={`Ajukan cetak ulang kardus ${requesting}`}
          busy={busy}
          onCancel={() => setRequesting(null)}
          onSubmit={reason => {
            onRequest(requesting, reason)
            setRequesting(null)
          }}
        />
      )}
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
              {admin && <th scope="col">Aksi</th>}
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
                  {detail.perBox !== null && carton.qty < detail.perBox && <small>tidak penuh</small>}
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
                  {carton.packing?.done ? (
                    <PackingCell packing={carton.packing} />
                  ) : (
                    (carton.packing?.by ?? '—')
                  )}
                  {carton.cancellations.map(item => (
                    <small key={item.at}>{`Dibatalkan ${formatDateTime(item.at)} · ${item.by} · ${item.reason}`}</small>
                  ))}
                </td>
                <td>
                  {carton.status ? (
                    <span className="resi-cell">
                      <span className={`resi-status tone-${carton.status === 'Selesai packing' || carton.status === 'Siap jalan' || carton.status === 'Terkirim' ? 'done' : 'ready'}`}>{carton.status}</span>
                      {carton.shipment && <small>{carton.shipment}</small>}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                {admin && (
                  <td>
                    <div className="ds-buttons">
                      {carton.print && <ReprintAction carton={carton.index} askable={carton.status === 'Siap packing' || carton.status === 'Dipacking'} detail={detail} busy={busy} onReprint={onReprint} onAsk={setRequesting} />}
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
