'use client'

import { History, Printer } from 'lucide-react'
import type { ReprintView } from '@/domain/po/reprint'
import type { Role } from '@/domain/roles'
import { SHIPMENT_STATUS_LABEL, type ShipmentRow } from '@/domain/shipping/shipment'
import { formatShipmentTime } from '@/lib/format'
import { RequestForm } from '../po/carton-table'
import { PrintNowButton } from '../po/reprint-progress'
import { ReprintRequestList } from '../po/reprint-requests'

const count = (value: number): string => value.toLocaleString('id-ID')

const fileHref = (shipmentId: string, fileId: string): string => `/api/v1/shipments/${shipmentId}/files/${fileId}`

const noteOf = (row: ShipmentRow): string => [row.printed.note, row.delivered?.note, row.cancelled?.reason].filter(Boolean).join(' · ') || '—'

const shownCartons = (row: ShipmentRow): number => {
  if (row.status === 'terkirim') return row.cartons.delivered
  if (row.status === 'siap_jalan') return row.cartons.open
  return row.cartons.printed
}

function CartonCount({ row }: { row: ShipmentRow }) {
  const shown = shownCartons(row)
  if (shown === row.cartons.printed) return <>{count(shown)}</>
  return (
    <>
      {count(shown)}
      <small>{`dari ${count(row.cartons.printed)}`}</small>
      {row.cartons.withdrawn > 0 && <small>{`${count(row.cartons.withdrawn)} ditarik, PO di-reject`}</small>}
    </>
  )
}

function TimeCell({ row }: { row: ShipmentRow }) {
  const files = row.files.filter(file => file.current).length
  return (
    <>
      {row.cancelled && <strong>{`${formatShipmentTime(row.cancelled.at)} · ${row.cancelled.by}`}</strong>}
      {row.delivered ? (
        <>
          {formatShipmentTime(row.delivered.at)}
          <small>{`${row.delivered.by} · ${files} file`}</small>
        </>
      ) : (
        <>
          {formatShipmentTime(row.printed.at)}
          <small>{`Dicetak ${row.printed.by}`}</small>
        </>
      )}
    </>
  )
}

type HistoryTableProps = {
  rows: ShipmentRow[]
  admin: boolean
  busy: boolean
  onValidate: (id: string) => void
  onReprint: (row: ShipmentRow) => void
  onAskReprint: (row: ShipmentRow) => void
  onCancel: (row: ShipmentRow) => void
}

function RowActions({ row, admin, busy, onValidate, onReprint, onAskReprint, onCancel }: Omit<HistoryTableProps, 'rows'> & { row: ShipmentRow }) {
  const current = row.files.filter(file => file.current)
  const old = row.files.filter(file => !file.current)
  const live = admin && row.status !== 'batal'
  return (
    <div className="ds-buttons sj-actions">
      {current.map((file, at) => (
        <a key={file.id} href={fileHref(row.id, file.id)} target="_blank" rel="noopener">
          {current.length === 1 ? 'Buka file' : `Buka file ${at + 1}`}
        </a>
      ))}
      {old.length > 0 && (
        <details className="sj-old-files">
          <summary>{`Bukti lama (${old.length})`}</summary>
          <ul>
            {old.map(file => (
              <li key={file.id}>
                <a href={fileHref(row.id, file.id)} target="_blank" rel="noopener">
                  {`${formatShipmentTime(file.at)} · ${file.name}`}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
      {admin && row.status === 'siap_jalan' && (
        <button type="button" disabled={busy} onClick={() => onValidate(row.id)}>
          Validasi
        </button>
      )}
      {live && row.reprint?.status === 'disetujui' && (
        <button type="button" className="is-primary" disabled={busy} onClick={() => onReprint(row)}>
          <Printer size={16} aria-hidden="true" />
          Cetak ulang
        </button>
      )}
      {live && row.reprint?.status === 'menunggu' && <small>Cetak ulang: menunggu Superadmin</small>}
      {live && !row.reprint && (
        <button type="button" disabled={busy} onClick={() => onAskReprint(row)}>
          Ajukan cetak ulang
        </button>
      )}
      {live && (
        <button type="button" className="is-danger" disabled={busy} onClick={() => onCancel(row)}>
          Batalkan surat jalan
        </button>
      )}
    </div>
  )
}

export function HistoryTable({ rows, ...actions }: HistoryTableProps) {
  if (rows.length === 0) return <p className="ds-hint">Belum ada surat jalan.</p>
  return (
    <div className="ds-scroll sj-history">
      <table>
        <thead>
          <tr>
            <th scope="col">Nomor</th>
            <th scope="col">Status</th>
            <th scope="col">PO</th>
            <th scope="col">Kardus</th>
            <th scope="col">Waktu</th>
            <th scope="col">Catatan</th>
            <th scope="col">Aksi</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <th scope="row">{row.number}</th>
              <td>
                {SHIPMENT_STATUS_LABEL[row.status]}
                {row.batch && <small>{row.batch}</small>}
              </td>
              <td>{row.poNumbers.join(', ')}</td>
              <td>
                <CartonCount row={row} />
              </td>
              <td>
                <TimeCell row={row} />
              </td>
              <td>{noteOf(row)}</td>
              <td>
                <RowActions row={row} {...actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

type HistoryPanelProps = Omit<HistoryTableProps, 'admin'> & {
  role: Role
  requests: ReprintView[]
  asking: ShipmentRow | null
  onAskClose: () => void
  onAskSubmit: (row: ShipmentRow, reason: string) => void
  onPrintRequest: (item: ReprintView) => void
  onDecided: () => void
  onSessionLost: () => void
}

export function HistoryPanel({ role, requests, asking, onAskClose, onAskSubmit, onPrintRequest, onDecided, onSessionLost, ...table }: HistoryPanelProps) {
  return (
    <section className="sop-panel ob-panel" aria-labelledby="sj-riwayat-judul">
      <header>
        <h2 id="sj-riwayat-judul">
          <History size={19} aria-hidden="true" />
          Riwayat surat jalan
        </h2>
      </header>
      {asking && <RequestForm label={`Ajukan cetak ulang surat jalan ${asking.number}`} busy={table.busy} onCancel={onAskClose} onSubmit={reason => onAskSubmit(asking, reason)} />}
      <ReprintRequestList
        items={requests}
        title="Permintaan cetak ulang surat jalan"
        superadmin={role === 'superadmin'}
        action={item => role === 'admin' && item.status === 'disetujui' && <PrintNowButton busy={table.busy} onPrint={() => onPrintRequest(item)} />}
        onDecided={onDecided}
        onSessionLost={onSessionLost}
      />
      <HistoryTable admin={role === 'admin'} {...table} />
    </section>
  )
}
