'use client'

import { useState } from 'react'
import { Printer, RotateCcw } from 'lucide-react'
import { BATCH_SHEETS, BATCH_SIZES, batchSheetPlan, defaultBatchSize, perSheet, type BatchSize, type SheetLayout } from '@/domain/po/batch-sheet'
import { shortDate } from '@/domain/po/lots'
import { REPRINT_STATUS_LABEL } from '@/domain/po/reprint'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import type { PoDetail } from '@/server/services/po-service'
import { BatchPrint, type BatchPrintJob } from './batch-print'

const CALIBRATION_KEY = 'bluecore-tj-kalibrasi-v1'

type SavedCalibration = Partial<Record<BatchSize, SheetLayout>>

const readCalibration = (): SavedCalibration => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CALIBRATION_KEY) ?? 'null')
    return parsed && typeof parsed === 'object' ? (parsed as SavedCalibration) : {}
  } catch {
    return {}
  }
}

const writeCalibration = (size: BatchSize, layout: SheetLayout | null) => {
  try {
    const saved = readCalibration()
    if (layout) saved[size] = layout
    else delete saved[size]
    localStorage.setItem(CALIBRATION_KEY, JSON.stringify(saved))
  } catch {
    return
  }
}

const layoutFor = (size: BatchSize): SheetLayout => ({ ...BATCH_SHEETS[size].layout, ...readCalibration()[size] })

const formatTime = (iso: string) => new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

type CalibrationField = { key: keyof SheetLayout; label: string; offset: (size: BatchSize) => number }

const CALIBRATION_FIELDS: CalibrationField[] = [
  { key: 'marginLeft', label: 'Margin kiri', offset: () => 0 },
  { key: 'marginTop', label: 'Margin atas', offset: () => 0 },
  { key: 'gapX', label: 'Pitch kolom', offset: size => BATCH_SHEETS[size].w },
  { key: 'gapY', label: 'Pitch baris', offset: size => BATCH_SHEETS[size].h },
  { key: 'shiftX', label: 'Geser X', offset: () => 0 },
  { key: 'shiftY', label: 'Geser Y', offset: () => 0 },
]

type BatchLabelPanelProps = { detail: PoDetail; onSaved: (detail: PoDetail, message: string) => void; onError: (message: string) => void; onSessionLost: () => void }

export function BatchLabelPanel({ detail, onSaved, onError, onSessionLost }: BatchLabelPanelProps) {
  const fit = defaultBatchSize(detail.variant)
  const [size, setSize] = useState<BatchSize>(fit)
  const [layout, setLayout] = useState<SheetLayout>(() => layoutFor(fit))
  const [startAt, setStartAt] = useState(1)
  const [busy, setBusy] = useState(false)
  const [printJob, setPrintJob] = useState<BatchPrintJob | null>(null)
  const lot = detail.job?.lots[0]
  const count = detail.qty
  const printed = detail.batchLabels
  const last = printed.at(-1)
  const request = detail.reprints.find(item => item.kind === 'batch' && item.status !== 'dipakai' && item.status !== 'ditolak')
  const approved = request?.status === 'disetujui' ? request : undefined
  const allowed = printed.length === 0 || approved !== undefined
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const slots = perSheet(layout)

  const changeSize = (next: BatchSize) => {
    setSize(next)
    setLayout(layoutFor(next))
    setStartAt(1)
  }

  const print = async () => {
    setBusy(true)
    onError('')
    const result = await apiSend(`/api/v1/purchase-orders/${detail.id}/batch-labels`, 'POST', approved ? { size, requestId: approved.id } : { size })
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (!result.ok) return onError(errorMessageOf(result))
    onSaved(result.data.purchaseOrder, result.data.message)
    setPrintJob({ size, layout, startAt, labels: { bn: result.data.bn, ed: result.data.ed, count: result.data.count } })
  }

  const ask = async () => {
    setBusy(true)
    onError('')
    const result = await apiSend(`/api/v1/purchase-orders/${detail.id}/reprint-requests`, 'POST', { kind: 'batch', reason: reason.trim() })
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (!result.ok) return onError(errorMessageOf(result))
    setAsking(false)
    setReason('')
    onSaved(result.data.purchaseOrder, 'Permintaan cetak ulang label batch dikirim ke Superadmin.')
  }

  const latest = detail.reprints.find(item => item.kind === 'batch')

  return (
    <div className="batch-panel">
      <div className="batch-head">
        <strong>Label batch (stiker BN/ED)</strong>
        {lot && <span>{`${lot.bn}: ${count.toLocaleString('id-ID')} stiker`}</span>}
      </div>
      {last && (
        <p className="ds-hint">
          {`Sudah dicetak ${formatTime(last.at)} oleh ${last.by} (${BATCH_SHEETS[last.size].label})${printed.length > 1 ? `, ${printed.length}×` : ''}.${latest && latest.status !== 'dipakai' ? ` Cetak ulang: ${REPRINT_STATUS_LABEL[latest.status]}.` : ''}`}
        </p>
      )}
      {allowed && (
        <div className="ds-buttons">
          <label className="ob-inline">
            Ukuran
            <select value={size} aria-label="Ukuran stiker batch" onChange={event => changeSize(event.target.value as BatchSize)}>
              {BATCH_SIZES.map(option => (
                <option key={option} value={option}>
                  {BATCH_SHEETS[option].label}
                  {option === fit ? ' · sesuai kemasan' : ''}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="is-primary" disabled={busy} onClick={() => void print()}>
            <Printer size={17} aria-hidden="true" />
            {`${printed.length ? 'Cetak ulang' : 'Cetak'} ${count.toLocaleString('id-ID')} stiker batch`}
          </button>
        </div>
      )}
      {!allowed && request?.status === 'menunggu' && <p className="ds-hint">Menunggu persetujuan Superadmin untuk cetak ulang.</p>}
      {!allowed && !request && asking && (
        <form
          className="ob-reason"
          onSubmit={event => {
            event.preventDefault()
            void ask()
          }}
        >
          <label>
            Alasan cetak ulang label batch
            <input autoFocus value={reason} maxLength={120} placeholder="Mis. stiker rusak saat dicetak" onChange={event => setReason(event.target.value)} />
          </label>
          <div className="ds-buttons">
            <button type="button" onClick={() => setAsking(false)}>
              Batal
            </button>
            <button type="submit" className="is-primary" disabled={busy || reason.trim().length < 3}>
              Ajukan ke Superadmin
            </button>
          </div>
        </form>
      )}
      {!allowed && !request && !asking && (
        <div className="ds-buttons">
          <button type="button" onClick={() => setAsking(true)}>
            <RotateCcw size={17} aria-hidden="true" />
            Ajukan cetak ulang
          </button>
        </div>
      )}
      <div className="tj-settings ds-buttons">
        <label className="ob-inline">
          Mulai dari label ke-
          <input type="number" min={1} max={slots} value={startAt} aria-label="Mulai dari label ke-" onChange={event => setStartAt(Math.min(slots, Math.max(1, Number(event.target.value) || 1)))} />
        </label>
        <span className="ds-hint">{`${batchSheetPlan(count, startAt, BATCH_SHEETS[size], layout).sheets.toLocaleString('id-ID')} lembar · ${slots} label per lembar`}</span>
        <button type="button" onClick={() => setPrintJob({ size, layout, startAt: 1, labels: null })}>
          Cetak uji posisi
        </button>
        <details>
          <summary>{`Kalibrasi posisi (${BATCH_SHEETS[size].name})`}</summary>
          <div className="tj-calib">
            {CALIBRATION_FIELDS.map(field => (
              <label key={field.key}>
                {`${field.label} (mm)`}
                <input
                  type="number"
                  step="0.1"
                  value={Math.round((layout[field.key] + field.offset(size)) * 100) / 100}
                  onChange={event => setLayout(current => ({ ...current, [field.key]: (Number(event.target.value) || 0) - field.offset(size) }))}
                />
              </label>
            ))}
            <div className="ds-buttons">
              <button type="button" onClick={() => writeCalibration(size, layout)}>
                Simpan pengaturan
              </button>
              <button
                type="button"
                onClick={() => {
                  writeCalibration(size, null)
                  setLayout({ ...BATCH_SHEETS[size].layout })
                }}
              >
                Kembalikan bawaan
              </button>
            </div>
          </div>
        </details>
      </div>
      <p className="ds-hint">
        <b>{`Ukuran kertas printer ${BATCH_SHEETS[size].sheet.w} × ${BATCH_SHEETS[size].sheet.h} mm (custom), skala 100%, Headers and footers mati.`}</b> Cetak uji posisi di kertas biasa dulu, lalu tumpuk di lembar label.
      </p>
      <BatchPrint job={printJob} onDone={() => setPrintJob(null)} />
    </div>
  )
}

export function BatchSample({ detail }: { detail: PoDetail }) {
  const lot = detail.job?.lots[0]
  const fit = defaultBatchSize(detail.variant)
  const bn = lot?.bn ?? 'MO/2/261126-01'
  const ed = lot ? shortDate(lot.ed) : '26/11/28'
  return (
    <div className="batch-sample" aria-label="Contoh label batch">
      {BATCH_SIZES.map(option => {
        const sheet = BATCH_SHEETS[option]
        const zoom = option === 'besar' ? 2 : 3
        const sticker = (scale: number) => (
          <div className="batch-sample-sticker" style={{ width: `${sheet.w * scale}mm`, height: `${sheet.h * scale}mm` }}>
            <span className="tj-text" style={{ fontSize: `${sheet.pt * scale}pt` }}>
              <span>BN:{bn}</span>
              <span>ED:{ed}</span>
            </span>
          </div>
        )
        return (
          <figure key={option} className={option === fit ? 'is-fit' : undefined}>
            <figcaption>
              <b>{`${option === 'besar' ? 'Besar' : 'Kecil'} · ${sheet.name}`}</b>
              {option === fit && <em>Sesuai kemasan PO ini</em>}
              <small>{`${option === 'besar' ? 'Kemasan 500 ml ke atas' : 'Kemasan di bawah 500 ml'} · ${sheet.w} × ${sheet.h} mm · ${perSheet(sheet.layout)} label per lembar`}</small>
            </figcaption>
            <div className="batch-sample-row">
              <div>
                <span>{`Diperbesar ${zoom}×`}</span>
                {sticker(zoom)}
              </div>
              <div>
                <span>Ukuran asli</span>
                {sticker(1)}
              </div>
            </div>
          </figure>
        )
      })}
    </div>
  )
}
