import { Fragment } from 'react'
import Link from 'next/link'
import { ArrowRight, CalendarClock, FileText, RotateCcw, TriangleAlert, Truck } from 'lucide-react'
import { IssueTag } from '@/components/workspace/issue-tag'
import { deadlineLabel, type DashboardData, type DeadlineRow, type NoteRow, type ProducingRow } from '@/domain/po/overview'
import { statusTone } from '@/domain/po/status'

const idNumber = (value: number): string => value.toLocaleString('id-ID')

const RING_RADIUS = 34

function PoNumber({ number }: { number: string }) {
  const parts = number.split('/')
  return parts.map((part, index) => (
    <Fragment key={index}>
      {part}
      {index < parts.length - 1 && (
        <>
          /<wbr />
        </>
      )}
    </Fragment>
  ))
}

function TileRing({ value, total, label }: { value: number; total: number; label: string }) {
  const share = total ? Math.min(1, value / total) : 0
  const circumference = 2 * Math.PI * RING_RADIUS
  return (
    <svg className="ob-ring" viewBox="0 0 84 84" role="img" aria-label={`${label}: ${value} dari ${total}`}>
      <circle cx="42" cy="42" r={RING_RADIUS} className="ob-ring-track" />
      <circle cx="42" cy="42" r={RING_RADIUS} className="ob-ring-fill" strokeDasharray={`${share * circumference} ${circumference}`} transform="rotate(-90 42 42)" />
      <text x="42" y="47" textAnchor="middle">{`${Math.round(share * 100)}%`}</text>
    </svg>
  )
}

function TileArrow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="ob-tile-arrow" aria-label={label} onClick={onClick}>
      <ArrowRight size={20} aria-hidden="true" />
    </button>
  )
}

export function DashboardTiles({ data, onDeadline, onProducing }: { data: DashboardData; onDeadline: () => void; onProducing: () => void }) {
  return (
    <div className="ob-bento ob-r27">
      <section className="ob-tile ob-tile-go is-red">
        <h2>Lewat Deadline</h2>
        <strong>{idNumber(data.lateCount)}</strong>
        <p>PO lewat deadline, belum Terkirim</p>
        <TileArrow label="Lihat tabel Deadline Terdekat" onClick={onDeadline} />
      </section>
      <section className="ob-tile ob-tile-go is-red">
        <h2>Deadline Hari Ini</h2>
        <strong>{idNumber(data.dueToday)}</strong>
        <p>PO jatuh tempo hari ini</p>
        <TileArrow label="Lihat tabel Deadline Terdekat" onClick={onDeadline} />
      </section>
      <section className="ob-tile ob-tile-ring is-yellow">
        <div>
          <h2>PO Tercetak Hari Ini</h2>
          <strong>{idNumber(data.printedToday)}</strong>
          <p>{`${idNumber(data.printedEver)} / ${idNumber(data.total)} PO sudah tercetak`}</p>
        </div>
        <TileRing value={data.printedEver} total={data.total} label="PO yang label kardusnya sudah dicetak" />
      </section>
      <section className="ob-tile ob-tile-go">
        <h2>Sedang Diproduksi</h2>
        <strong>{idNumber(data.producing)}</strong>
        <p>label batch sudah dicetak, label kardus belum</p>
        <TileArrow label="Lihat tabel Sedang Diproduksi" onClick={onProducing} />
      </section>
      <section className="ob-tile ob-tile-go">
        <h2>PO Baru</h2>
        <strong>{idNumber(data.fresh)}</strong>
        <p>{`dari ${idNumber(data.total)} PO masuk`}</p>
        <Link className="ob-tile-arrow" href="/po" aria-label="Buka daftar PO">
          <ArrowRight size={20} aria-hidden="true" />
        </Link>
      </section>
    </div>
  )
}

export function ShipLinks() {
  return (
    <div className="ob-soon ob-r27-soon">
      <Link className="ob-soon-live" href="/pengiriman">
        <Truck size={28} aria-hidden="true" />
        <span>
          <strong>Validasi Kirim</strong>
          <small>Cetak surat jalan per batch, lalu upload surat jalan bertanda tangan</small>
        </span>
        <ArrowRight size={20} aria-hidden="true" />
      </Link>
      <button type="button" disabled aria-disabled="true" title="Retur: belum tersedia">
        <RotateCcw size={28} aria-hidden="true" />
        <span>
          <strong>Retur</strong>
          <small>Barang kembali dari Flexofast</small>
        </span>
        <em>Belum tersedia</em>
      </button>
    </div>
  )
}

const rowClass = (row: DeadlineRow): string | undefined => [row.late ? 'is-late' : '', row.reprintOk ? 'is-reprint-ok' : ''].join(' ').trim() || undefined

export function DeadlinePanel({ rows, flash, onOpen }: { rows: DeadlineRow[]; flash: boolean; onOpen: (id: string) => void }) {
  return (
    <section id="ob-deadline" className={`sop-panel ob-panel ob-deadline is-red${flash ? ' is-flash' : ''}`}>
      <header>
        <h2>
          <CalendarClock size={19} aria-hidden="true" />
          Deadline Terdekat
        </h2>
        <Link className="po-action is-primary" href="/po">
          Semua PO
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      <div className="ds-scroll ob-inner-table">
        <table>
          <thead>
            <tr>
              <th scope="col">No. PO</th>
              <th scope="col">Deadline</th>
              <th scope="col">Produk</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id} className={rowClass(row)}>
                <th scope="row">
                  <button type="button" className="po-open" onClick={() => onOpen(row.id)}>
                    <PoNumber number={row.number} />
                  </button>
                  <IssueTag issue={row.issue} />
                  {row.reprintOk && <small className="po-tag-reprint">Pengajuan diterima</small>}
                </th>
                <td className={row.late ? 'is-late-cell' : undefined}>{deadlineLabel(row.deadline)}</td>
                <td>
                  {row.product}
                  <small>{row.variant}</small>
                </td>
                <td>
                  <span className={`resi-status tone-${statusTone(row.status)}`}>{row.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="ds-hint">Tidak ada PO yang belum Terkirim.</p>}
      </div>
    </section>
  )
}

export function ProducingPanel({ count, rows, onOpen }: { count: number; rows: ProducingRow[]; onOpen: (id: string) => void }) {
  return (
    <section id="ob-running" className="sop-panel ob-panel ob-running" aria-label="Sedang Diproduksi">
      <header>
        <h2>
          <FileText size={19} aria-hidden="true" />
          {'Sedang Diproduksi '}
          <span className="ob-new-count">{idNumber(count)}</span>
        </h2>
      </header>
      {rows.length > 0 ? (
        <div className="ds-scroll ob-inner-table">
          <table>
            <thead>
              <tr>
                <th scope="col">No. PO</th>
                <th scope="col">Produk</th>
                <th scope="col">Label batch dicetak</th>
                <th scope="col">
                  <span className="sr-only">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id} className={row.reprintOk ? 'is-reprint-ok' : undefined}>
                  <th scope="row">
                    <PoNumber number={row.number} />
                    <IssueTag issue={row.issue} />
                  </th>
                  <td>
                    {row.product}
                    <small>{row.variant}</small>
                  </td>
                  <td>
                    {deadlineLabel(row.batchOn)}
                    <small>{row.batchBy}</small>
                  </td>
                  <td>
                    <button type="button" className="ds-manage" aria-label={`Buka ${row.number}`} onClick={() => onOpen(row.id)}>
                      Buka
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="ds-hint">Belum ada PO yang sedang diproduksi. PO menjadi Sedang diproduksi saat label batch dicetak.</p>
      )}
    </section>
  )
}

export function PackingNotes({ notes, onOpen }: { notes: NoteRow[]; onOpen: (id: string) => void }) {
  return notes.map(note => (
    <aside key={note.id} className="ob-diff-banner" role="note" aria-label={`Selisih ${note.number}`}>
      <TriangleAlert size={28} aria-hidden="true" />
      <p>
        <button type="button" className="po-open" onClick={() => onOpen(note.id)}>
          {note.number}
        </button>
        <IssueTag issue={note.issue} />
        {` ${note.text}.`}
      </p>
    </aside>
  ))
}
