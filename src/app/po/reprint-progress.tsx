'use client'

import { useState } from 'react'
import { Check, Printer } from 'lucide-react'
import { REPRINT_CHUNK } from '@/domain/po/reprint'
import { rangesText } from '@/domain/shipping/sheet'

type ReprintProgressProps = { left: number[]; pending: number[]; busy: boolean; onPrint: () => void; onConfirm: (lastPrinted: number | null) => void }

export function PrintNowButton({ busy, count, onPrint }: { busy: boolean; count?: number; onPrint: () => void }) {
  return (
    <button type="button" className="is-primary reprint-now" disabled={busy} onClick={onPrint}>
      <Printer size={16} aria-hidden="true" />
      {count === undefined ? 'Cetak sekarang' : `Cetak sekarang (${count})`}
    </button>
  )
}

function PrintedQuestion({ pending, busy, onConfirm }: Pick<ReprintProgressProps, 'pending' | 'busy' | 'onConfirm'>) {
  const [last, setLast] = useState(pending.at(-1) ?? 0)
  const known = pending.includes(last)
  return (
    <form
      className="ob-reason reprint-question"
      onSubmit={event => {
        event.preventDefault()
        if (known && !busy) onConfirm(last)
      }}
    >
      <label>
        Tercetak sampai kardus berapa?
        <input type="number" autoFocus min={pending[0]} max={pending.at(-1)} value={last || ''} onChange={event => setLast(Number(event.target.value))} />
      </label>
      <p className="ds-hint">{known ? `Dikirim ke dialog cetak: kardus ${rangesText(pending)}. Yang belum tercetak bisa dicetak lagi tanpa pengajuan baru.` : `Pilih salah satu dari kardus ${rangesText(pending)}.`}</p>
      <div className="ds-buttons">
        <button type="button" disabled={busy} onClick={() => onConfirm(null)}>
          Belum ada yang tercetak
        </button>
        <button type="submit" className="is-primary" disabled={busy || !known}>
          <Check size={17} aria-hidden="true" />
          Simpan
        </button>
      </div>
    </form>
  )
}

export function ReprintProgress({ left, pending, busy, onPrint, onConfirm }: ReprintProgressProps) {
  if (pending.length > 0) return <PrintedQuestion pending={pending} busy={busy} onConfirm={onConfirm} />
  if (left.length === 0) return null
  return (
    <>
      <PrintNowButton busy={busy} count={left.length} onPrint={onPrint} />
      {left.length > REPRINT_CHUNK && <small>{`Dikirim ${REPRINT_CHUNK} label per dialog cetak.`}</small>}
    </>
  )
}
