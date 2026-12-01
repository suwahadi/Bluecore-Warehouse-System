'use client'

import { useState } from 'react'
import { Printer } from 'lucide-react'
import type { PoDetail } from '@/server/services/po-service'
import { previewSticker } from './sticker-logic'
import { StickerPair } from './stickers'

type CartonPrintControlsProps = { detail: PoDetail; busy: boolean; onPrint: (from: number, to: number) => void }

export function CartonPrintControls({ detail, busy, onPrint }: CartonPrintControlsProps) {
  const unprinted = (detail.job?.cartons ?? []).filter(carton => !carton.print).map(carton => carton.index)
  const [from, setFrom] = useState(unprinted[0] ?? 1)
  const [to, setTo] = useState(unprinted.at(-1) ?? 1)
  const [previewing, setPreviewing] = useState(false)
  const chosen = unprinted.filter(index => index >= from && index <= to)
  const total = detail.cartons.total
  const needsBatch = detail.batchLabels.length === 0 && (detail.job?.cartons ?? []).every(carton => !carton.print)
  const sticker = previewing && unprinted[0] !== undefined ? previewSticker(detail, unprinted[0]) : null

  return (
    <>
      {unprinted.length > 0 ? (
        <div className="ds-buttons">
          <button type="button" onClick={() => setPreviewing(current => !current)}>
            {previewing ? 'Tutup contoh label kardus' : 'Lihat contoh label kardus'}
          </button>
          <label className="ob-inline">
            Kardus <input type="number" min={1} max={total} value={from} aria-label="Cetak mulai kardus" onChange={event => setFrom(Number(event.target.value))} /> sampai{' '}
            <input type="number" min={1} max={total} value={to} aria-label="Cetak sampai kardus" onChange={event => setTo(Number(event.target.value))} />
          </label>
          {needsBatch ? (
            <button type="button" className="is-primary" disabled title="Cetak label batch dulu">
              <Printer size={17} aria-hidden="true" />
              Cetak label batch dulu
            </button>
          ) : (
            <button type="button" className="is-primary" disabled={busy || chosen.length === 0 || detail.changes.length > 0} onClick={() => onPrint(from, to)}>
              <Printer size={17} aria-hidden="true" />
              Cetak {chosen.length} label
            </button>
          )}
        </div>
      ) : (
        <p className="ds-hint">Semua label kardus sudah dicetak. Cetak ulang diajukan di tabel kardus.</p>
      )}
      <p className="ds-hint">
        Satu kardus = sepasang stiker: PRODUKSI (tempel sebelum packing, discan saat buka/tutup) dan FULFILLMENT (tempel setelah kardus ditutup); barcode NOMOR PO ada di keduanya. Halaman cetak otomatis 10 × 15 cm tanpa margin.{' '}
        <b>Kertas printer harus 100 × 150 mm dan Headers and footers dimatikan</b> (driver printer thermal diatur IT).
      </p>
      {sticker && (
        <div className="ol-screen ol-pair">
          <StickerPair sticker={sticker} />
        </div>
      )}
    </>
  )
}
