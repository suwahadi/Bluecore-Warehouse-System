'use client'

import { useState, type FormEvent } from 'react'
import { CalendarDays, TriangleAlert } from 'lucide-react'
import { batchNumber, expiryDate, shortDate, suggestSeq } from '@/domain/po/lots'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import { formatDateTime } from '@/lib/format'
import type { PoDetail } from '@/server/services/po-service'
import { initialBatch, toLotInputs, type FormBatch } from './lots-form-logic'

type LotsFormProps = { detail: PoDetail; onSaved: (detail: PoDetail, message: string) => void; onSessionLost: () => void }

const DATE = /^\d{4}-\d{2}-\d{2}$/

const preview = (detail: PoDetail, batch: FormBatch): { bn: string; ed: string } => {
  if (!DATE.test(batch.producedOn) || !detail.code || detail.manufacturerNo === null || batch.seq < 1 || batch.seq > 99) return { bn: '—', ed: '—' }
  return { bn: batchNumber(detail.code, detail.manufacturerNo, batch.producedOn, batch.seq), ed: shortDate(expiryDate(batch.producedOn)) }
}

export function LotsForm({ detail, onSaved, onSessionLost }: LotsFormProps) {
  const job = detail.job
  const total = detail.cartons.total
  const [editing, setEditing] = useState(!job)
  const [batch, setBatch] = useState(() => initialBatch(job?.lots ?? null, total))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const update = (change: Partial<FormBatch>) => setBatch(current => ({ ...current, ...change }))

  const changeDate = (producedOn: string) => {
    const seq = producedOn && detail.code && detail.ean13 ? suggestSeq([], producedOn, detail.peerLots, { ean13: detail.ean13, code: detail.code }) : batch.seq
    update({ producedOn, seq })
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    const result = await apiSend(`/api/v1/purchase-orders/${detail.id}/lots`, 'PUT', { lots: toLotInputs(batch), issue: detail.issue })
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (!result.ok) return setError(errorMessageOf(result))
    setEditing(false)
    onSaved(result.data.purchaseOrder, 'BN dan ED tersimpan. Label bisa dicetak.')
  }

  if (!editing && job) {
    return (
      <section>
        <h3>
          <CalendarDays size={18} aria-hidden="true" />
          Tanggal produksi, BN, dan ED
        </h3>
        <div className="ds-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Kardus</th>
                <th scope="col">Tanggal produksi</th>
                <th scope="col">BN</th>
                <th scope="col">ED</th>
                <th scope="col">Diisi</th>
              </tr>
            </thead>
            <tbody>
              {job.lots.map(lot => (
                <tr key={lot.id}>
                  <th scope="row">
                    {lot.from}–{lot.to}
                  </th>
                  <td>{shortDate(lot.producedOn)}</td>
                  <td>
                    <code>{lot.bn}</code>
                  </td>
                  <td>{shortDate(lot.ed)}</td>
                  <td>
                    {lot.by}
                    <small>{formatDateTime(lot.at)}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ds-buttons">
          <button
            type="button"
            onClick={() => {
              setBatch(initialBatch(job.lots, total))
              setEditing(true)
            }}
          >
            Ubah
          </button>
        </div>
      </section>
    )
  }

  return (
    <section>
      <h3>
        <CalendarDays size={18} aria-hidden="true" />
        Tanggal produksi, BN, dan ED
      </h3>
      {!job && (
        <p className="ob-notice">
          <TriangleAlert size={18} aria-hidden="true" />
          Isi tanggal produksi dulu. Label belum bisa dicetak.
        </p>
      )}
      <form className="ob-lots" onSubmit={submit}>
        <fieldset>
          <legend>BN PO ini</legend>
          <label>
            Tanggal produksi
            <input type="date" required value={batch.producedOn} onChange={event => changeDate(event.target.value)} />
          </label>
          <label>
            Urutan
            <input type="number" min={1} max={99} required value={batch.seq} onChange={event => update({ seq: Number(event.target.value) })} />
          </label>
          <label>
            Kardus
            <span className="ob-range">
              <input type="number" aria-label="Batch 1 mulai kardus" value={batch.from} readOnly />–
              <input type="number" aria-label="Batch 1 sampai kardus" value={batch.to} readOnly />
            </span>
          </label>
          <dl>
            <div>
              <dt>BN</dt>
              <dd>
                <code>{preview(detail, batch).bn}</code>
              </dd>
            </div>
            <div>
              <dt>ED</dt>
              <dd>{preview(detail, batch).ed}</dd>
            </div>
          </dl>
        </fieldset>
        {error && (
          <p role="alert" className="sa-error">
            {error}
          </p>
        )}
        <div className="ds-buttons">
          {job && (
            <button
              type="button"
              onClick={() => {
                setBatch(initialBatch(job.lots, total))
                setEditing(false)
                setError('')
              }}
            >
              Batal
            </button>
          )}
          <button type="submit" className="is-primary" disabled={busy}>
            Simpan BN dan ED
          </button>
        </div>
      </form>
    </section>
  )
}
