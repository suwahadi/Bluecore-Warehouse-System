import { CircleCheck, CircleX, FileCheck2 } from 'lucide-react'
import type { SjRowStatus } from '@/domain/shipping/sj-match'
import { updateState, type SjResult } from './sj-result'

const STATUS_LABEL: Record<SjRowStatus, string> = { cocok: 'Cocok', luar: 'Tidak di surat jalan ini', ganda: 'Ganda di dokumen', tak_terbaca: 'Tidak terbaca' }

const BLOCKED_HINT = {
  rows: 'Update nonaktif: perbaiki dulu baris bertanda ✕ di surat jalan, lalu upload ulang.',
  file: 'Upload foto atau PDF surat jalan bertanda tangan sebagai bukti, lalu Update.',
} as const

type SjResultViewProps = {
  result: SjResult | null
  busy: boolean
  note: string
  last: string
  onNote: (note: string) => void
  onCancel: () => void
  onUpdate: () => void
}

const RowIcon = ({ ok }: { ok: boolean }) => (ok ? <CircleCheck size={18} aria-hidden="true" /> : <CircleX size={18} aria-hidden="true" />)

function RejectBlock({ result }: { result: SjResult }) {
  return (
    <div className="sj-reject" role="alert">
      <h3>Ditolak, bukan surat jalan yang valid</h3>
      <ul>
        {result.problems.map(problem => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
      {result.checks.length > 0 && (
        <ul className="sj-checks">
          {result.checks.map(check => (
            <li key={check.label} className={check.ok ? 'is-ok' : 'is-bad'}>
              {check.ok ? `✓ Terbaca: ${check.label}` : `✕ Kurang: ${check.label}`}
            </li>
          ))}
        </ul>
      )}
      <p>Upload surat jalan yang benar: PDF digital dari sistem, atau foto yang jelas dengan cahaya cukup.</p>
    </div>
  )
}

function CartonRows({ result }: { result: SjResult }) {
  if (!result.match) return null
  const { unknown, pos } = result.match
  return (
    <>
      {unknown.length > 0 && (
        <div className="sj-po">
          <h3>Tidak dikenal</h3>
          <ul>
            {unknown.map((item, at) => (
              <li key={`${item.label}-${at}`} className="is-bad">
                <RowIcon ok={false} />
                <span>
                  <code>{item.label}</code>
                  {` ${item.detail}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pos.map(po => (
        <div key={po.number} className="sj-po">
          <h3>
            {po.number}
            <small>{po.product}</small>
          </h3>
          {po.rows.length > 0 && (
            <ul>
              {po.rows.map(row => (
                <li key={row.label} className={row.status === 'cocok' ? 'is-ok' : 'is-bad'}>
                  <RowIcon ok={row.status === 'cocok'} />
                  <span className="sj-row-name">
                    <strong>{row.label}</strong>
                    {row.code && <small>{row.code}</small>}
                  </span>
                  <span>
                    <b>{STATUS_LABEL[row.status]}</b>
                    {` · ${row.detail}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {po.missing.length > 0 && <p className="sj-missing">{`Belum ikut (${po.missing.length}): ${po.missing.join(', ')}. Pengiriman sebagian boleh; kardus ini kembali ke Selesai packing.`}</p>}
        </div>
      ))}
    </>
  )
}

export function SjResultView({ result, busy, note, last, onNote, onCancel, onUpdate }: SjResultViewProps) {
  if (!result) return <p className="sj-last">{last}</p>
  const state = updateState(result)
  const count = state === 'rejected' ? 0 : (result.match?.matched.length ?? 0)
  const summary = [result.files.map(file => file.name).join(', '), result.note].filter(Boolean).join(' · ')
  return (
    <>
      <p className="sj-note">
        {summary}
        {result.number && (
          <>
            {' '}
            Nomor surat jalan: <b>{result.number}</b>.
          </>
        )}
      </p>
      {state === 'rejected' ? <RejectBlock result={result} /> : <CartonRows result={result} />}
      <label className="sj-update-note">
        Catatan (opsional, tampil di riwayat)
        <input value={note} maxLength={300} autoComplete="off" placeholder="Mis. 1 kardus penyok, diterima" disabled={busy} onChange={event => onNote(event.target.value)} />
      </label>
      <div className="ds-buttons">
        <button type="button" disabled={busy} onClick={onCancel}>
          Batal
        </button>
        <button type="button" className="is-primary" disabled={busy || state !== 'ok'} onClick={onUpdate}>
          <FileCheck2 size={16} aria-hidden="true" />
          {busy ? 'Menyimpan…' : `Update (${count} kardus)`}
        </button>
      </div>
      {(state === 'rows' || state === 'file') && <p className="sj-block">{BLOCKED_HINT[state]}</p>}
      <p className="sj-last">{last}</p>
    </>
  )
}
