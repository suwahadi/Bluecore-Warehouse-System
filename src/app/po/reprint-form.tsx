'use client'

import { useState } from 'react'
import { RotateCcw, Send, X } from 'lucide-react'
import { reprintTargets, type ReprintCarton } from '@/domain/po/reprint'
import { rangesText } from '@/domain/shipping/sheet'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import type { PoDetail } from '@/server/services/po-service'

export type ReprintChoice = { all: boolean; from: number; to: number; reason: string }

type ReprintFieldsProps = { cartons: ReprintCarton[]; choice: ReprintChoice; busy: boolean; error: string; onChange: (change: Partial<ReprintChoice>) => void; onClose: () => void; onSubmit: () => void }

const MIN_REASON = 3

const rangeOf = (choice: ReprintChoice, total: number): { from: number; to: number } => (choice.all ? { from: 1, to: total } : { from: choice.from, to: choice.to })

export const reprintBody = (choice: ReprintChoice, total: number, issue: number) => ({ kind: 'label' as const, ...rangeOf(choice, total), reason: choice.reason.trim(), issue })

export function ReprintFields({ cartons, choice, busy, error, onChange, onClose, onSubmit }: ReprintFieldsProps) {
  const total = cartons.length
  const everything = reprintTargets(cartons, 1, total).eligible.length
  const { from, to } = rangeOf(choice, total)
  const { eligible, unprinted, shipped } = reprintTargets(cartons, from, to)
  const ready = eligible.length > 0 && choice.reason.trim().length >= MIN_REASON
  const skipped = [
    ...(shipped.length > 0 ? [`Kardus ${rangesText(shipped)} sudah Terkirim dan tidak ikut diajukan.`] : []),
    ...(unprinted.length > 0 ? [`Kardus ${rangesText(unprinted)} belum pernah dicetak dan tidak ikut diajukan.`] : []),
  ]
  return (
    <form
      className="ob-lots reprint-form"
      onSubmit={event => {
        event.preventDefault()
        if (ready && !busy) onSubmit()
      }}
    >
      <h3>
        <RotateCcw size={18} aria-hidden="true" />
        Ajukan cetak ulang
      </h3>
      <label className="reprint-choice">
        <input type="radio" name="pilihan-cetak-ulang" checked={choice.all} onChange={() => onChange({ all: true })} />
        {`Semua label (${everything} kardus)`}
      </label>
      <div className="reprint-choice">
        <label className="reprint-choice">
          <input type="radio" name="pilihan-cetak-ulang" checked={!choice.all} onChange={() => onChange({ all: false })} />
          Dari kardus
        </label>
        <input type="number" min={1} max={total} value={choice.from || ''} aria-label="Cetak ulang dari kardus" onChange={event => onChange({ all: false, from: Number(event.target.value) })} />
        <span>hingga</span>
        <input type="number" min={1} max={total} value={choice.to || ''} aria-label="Cetak ulang hingga kardus" onChange={event => onChange({ all: false, to: Number(event.target.value) })} />
      </div>
      {skipped.map(note => (
        <p key={note} className="ds-hint">
          {note}
        </p>
      ))}
      <label>
        Alasan (wajib)
        <input name="alasan-cetak-ulang" autoComplete="off" value={choice.reason} maxLength={120} placeholder="Printer macet di kardus 20" onChange={event => onChange({ reason: event.target.value })} />
      </label>
      {error && (
        <p role="alert" className="sa-error ob-flush">
          {error}
        </p>
      )}
      <div className="ds-buttons is-split">
        <button type="button" onClick={onClose}>
          <X size={17} aria-hidden="true" />
          Tutup
        </button>
        <button type="submit" className="is-primary" disabled={busy || !ready}>
          <Send size={17} aria-hidden="true" />
          {busy ? 'Mengirim…' : `Ajukan ${eligible.length} kardus ke Superadmin`}
        </button>
      </div>
    </form>
  )
}

type ReprintFormProps = { detail: PoDetail; cartons: ReprintCarton[]; onClose: () => void; onSaved: (detail: PoDetail, message: string) => void; onSessionLost: () => void }

export function ReprintForm({ detail, cartons, onClose, onSaved, onSessionLost }: ReprintFormProps) {
  const [choice, setChoice] = useState<ReprintChoice>({ all: true, from: 1, to: cartons.length, reason: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async () => {
    setBusy(true)
    setError('')
    const body = reprintBody(choice, cartons.length, detail.issue)
    const { eligible } = reprintTargets(cartons, body.from, body.to)
    const result = await apiSend(`/api/v1/purchase-orders/${detail.id}/reprint-requests`, 'POST', body)
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (!result.ok) return setError(errorMessageOf(result))
    setChoice(current => ({ ...current, reason: '' }))
    onSaved(result.data.purchaseOrder, `Permintaan cetak ulang ${eligible.length} kardus dikirim ke Superadmin.`)
  }

  return <ReprintFields cartons={cartons} choice={choice} busy={busy} error={error} onChange={change => setChoice(current => ({ ...current, ...change }))} onClose={onClose} onSubmit={() => void submit()} />
}
