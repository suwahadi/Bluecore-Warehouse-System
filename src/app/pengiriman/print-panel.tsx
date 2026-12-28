'use client'

import { useState } from 'react'
import { Printer } from 'lucide-react'
import { IssueTag } from '@/components/workspace/issue-tag'
import type { Role } from '@/domain/roles'
import type { ShipmentRow } from '@/domain/shipping/shipment'
import type { ReadyView } from '@/server/services/shipment-service'

type PrintPanelProps = {
  role: Role
  ready: ReadyView
  senderReady: boolean
  recipientReady: boolean
  busy: boolean
  onPrint: (poIds: string[], note: string | null) => void
}

const optionValue = (key: string): string => key || 'tanpa-tanggal'

export const printRoundKey = (rows: readonly ShipmentRow[]): string => rows.reduce((latest, row) => (row.printed.at > latest ? row.printed.at : latest), '')

const count = (value: number): string => value.toLocaleString('id-ID')

function PanelBody({ role, ready, senderReady, recipientReady, busy, onPrint }: PrintPanelProps) {
  const [selected, setSelected] = useState('')
  const [chosen, setChosen] = useState<string[]>([])
  const [note, setNote] = useState('')
  if (role !== 'admin') return <p className="ds-hint">Lihat saja. Cetak surat jalan dilakukan Admin produsen.</p>
  if (ready.count === 0) return <p className="ds-hint">Belum ada kardus selesai packing yang belum masuk surat jalan.</p>
  if (!senderReady)
    return (
      <p className="sa-error">
        Lengkapi alamat produsen dulu: alamat dan telp pengirim belum diisi. <a href="#data-pengirim">Isi data pengirim</a>
      </p>
    )
  if (!recipientReady) return <p className="sa-error">Data penerima surat jalan belum diatur Superadmin.</p>
  const batch = ready.batches.find(item => optionValue(item.key) === selected)
  const allChosen = batch !== undefined && batch.pos.length > 0 && batch.pos.every(po => chosen.includes(po.id))
  return (
    <>
      <label className="sj-batch-date">
        1. Pilih tanggal terbit PO (batch)
        <select
          value={selected}
          onChange={event => {
            setSelected(event.target.value)
            setChosen([])
          }}
        >
          <option value="">Pilih tanggal</option>
          {ready.batches.map(item => (
            <option key={optionValue(item.key)} value={optionValue(item.key)}>{`${item.label} · ${count(item.pos.length)} PO`}</option>
          ))}
        </select>
      </label>
      {batch && (
        <>
          {batch.key ? (
            <p className="sj-step">
              2. Pilih PO, lalu cetak. Kop surat jalan memuat nomor batch <b>{batch.label}</b>.
            </p>
          ) : (
            <p className="sj-step">2. Pilih PO, lalu cetak.</p>
          )}
          <div className="ds-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">
                    <input type="checkbox" aria-label="Pilih semua PO batch ini" checked={allChosen} onChange={event => setChosen(event.target.checked ? batch.pos.map(po => po.id) : [])} />
                  </th>
                  <th scope="col">No. PO</th>
                  <th scope="col">Produk</th>
                  <th scope="col">Kardus</th>
                </tr>
              </thead>
              <tbody>
                {batch.pos.map(po => (
                  <tr key={po.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${po.number}`}
                        checked={chosen.includes(po.id)}
                        onChange={event => setChosen(current => (event.target.checked ? [...current, po.id] : current.filter(id => id !== po.id)))}
                      />
                    </td>
                    <th scope="row">
                      {po.number}
                      <IssueTag issue={po.issue} />
                    </th>
                    <td>
                      {po.product}
                      <small>{po.variant}</small>
                    </td>
                    <td>{count(po.cartons)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <form
            className="sj-print-form"
            onSubmit={event => {
              event.preventDefault()
              if (chosen.length > 0) onPrint(chosen, note.trim() || null)
            }}
          >
            <label>
              Catatan (opsional)
              <textarea rows={2} maxLength={300} value={note} onChange={event => setNote(event.target.value)} placeholder="Selisih, barang kurang, atau rusak" />
            </label>
            <div className="ds-buttons">
              <button type="submit" className="is-primary" disabled={busy || chosen.length === 0}>
                <Printer size={16} aria-hidden="true" />
                {`Cetak surat (${count(chosen.length)} PO, 2 lembar)`}
              </button>
            </div>
            <p className="ds-hint">
              A4 tegak, skala 100%. <b>Matikan Headers and footers di dialog cetak.</b> Satu pilihan batch dicetak 1×; cetak ulang diajukan ke Superadmin di Riwayat.
            </p>
          </form>
        </>
      )}
    </>
  )
}

export function PrintPanel(props: PrintPanelProps) {
  return (
    <section className="sop-panel ob-panel sj-batch" aria-labelledby="sj-cetak-judul">
      <header>
        <h2 id="sj-cetak-judul">
          <Printer size={19} aria-hidden="true" />
          Cetak surat jalan
        </h2>
        <span>{`${count(props.ready.count)} PO siap`}</span>
      </header>
      <PanelBody {...props} />
    </section>
  )
}
