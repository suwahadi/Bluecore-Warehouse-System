'use client'

import { useImperativeHandle, useState, type ChangeEvent, type FormEvent, type Ref } from 'react'
import { FileCheck2, Upload } from 'lucide-react'
import type { Role } from '@/domain/roles'
import { pickEvidence } from '@/domain/shipping/evidence'
import { deliveredMessage, type ShipmentDetail, type ShipmentRow } from '@/domain/shipping/shipment'
import { resolveSjNumber } from '@/domain/shipping/sj-match'
import { readSjDocument } from '@/domain/shipping/sj-text'
import { apiGet, apiSendForm, errorMessageOf } from '@/lib/api-client'
import { formatDeliveryTime } from '@/lib/format'
import { namedEvidence } from './evidence-files'
import { loadGlyphReference } from './glyph-fonts'
import { ocrImages } from './ocr'
import { renderPdfPages } from './pdf-render'
import { isLoadProblem, readProblem, readSjFiles } from './read-files'
import { fileResult, lookupResult, lookupTarget, readingProof, rejectedResult, type SjResult } from './sj-result'
import { SjResultView } from './sj-result-view'

const ACCEPT = 'application/pdf,.pdf,image/png,image/jpeg,.png,.jpg,.jpeg'

const lastText = (last: { at: string; by: string } | null): string => (last ? `Terakhir diupdate ${formatDeliveryTime(last.at)} oleh ${last.by}` : 'Belum pernah diupdate')

export type ValidationHandle = { lookup: (number: string) => void }

type ValidationPanelProps = {
  role: Role
  rows: ShipmentRow[]
  ownCode: string
  lastDelivery: { at: string; by: string } | null
  onDelivered: (message: string) => void
  onSessionLost: () => void
  onStale: () => void
  ref?: Ref<ValidationHandle>
}

function ValidationForm({ rows, ownCode, lastDelivery, onDelivered, onSessionLost, onStale, ref }: Omit<ValidationPanelProps, 'role'>) {
  const [result, setResult] = useState<SjResult | null>(null)
  const [progress, setProgress] = useState<{ names: string; percent: number | null } | null>(null)
  const [number, setNumber] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [inputKey, setInputKey] = useState(0)
  const hasReady = rows.some(row => row.status === 'siap_jalan')

  const loadDetail = async (row: ShipmentRow): Promise<ShipmentDetail | null> => {
    const response = await apiGet(`/api/v1/shipments/${row.id}`)
    if (response.status === 401) {
      onSessionLost()
      return null
    }
    if (!response.ok) {
      setError(errorMessageOf(response))
      return null
    }
    const detail: ShipmentDetail = response.data.shipment
    if (detail.version !== row.version) onStale()
    if (detail.status === 'siap_jalan') return detail
    setError(`Surat jalan ${detail.number} tidak lagi Siap jalan.`)
    return null
  }

  const readFiles = async (files: File[]) => {
    setBusy(true)
    setResult(null)
    const names = files.map(file => file.name).join(', ')
    setProgress({ names, percent: null })
    try {
      const reading = await readSjFiles(files, { ocr: ocrImages, render: renderPdfPages, glyphs: loadGlyphReference }, percent => setProgress({ names, percent }))
      const doc = readSjDocument(reading.text)
      const target = resolveSjNumber(doc.numbers, rows, ownCode)
      const wanted = target.row && !target.problem ? target.row : null
      const detail = wanted ? await loadDetail(wanted) : null
      if (wanted && !detail) return
      setResult(fileResult({ files, reading, doc, target, detail, ownCode }))
    } catch (caught) {
      const problem = readProblem(caught)
      if (isLoadProblem(problem)) setError(problem)
      else setResult(rejectedResult(files, problem))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const pickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = pickEvidence([], [...(event.target.files ?? [])])
    event.target.value = ''
    setError(picked.error)
    if (picked.files.length > 0) void readFiles(picked.files)
  }

  const search = async (value: string) => {
    if (busy) return
    const found = lookupTarget(rows, value, result)
    if ('error' in found) return setError(found.error)
    setError('')
    setBusy(true)
    const detail = await loadDetail(found.row)
    setBusy(false)
    if (detail) setResult(lookupResult(result, found.row, detail))
  }

  useImperativeHandle(ref, () => ({
    lookup: (value: string) => {
      setNumber(value)
      void search(value)
    },
  }))

  const reset = () => {
    setResult(null)
    setNumber('')
    setNote('')
    setError('')
    setInputKey(key => key + 1)
  }

  const update = async () => {
    const proof = result ? readingProof(result) : null
    if (!result?.detail || !result.match || !proof || busy) return
    setBusy(true)
    setError('')
    const form = new FormData()
    for (const file of await namedEvidence(result.files, result.detail.number)) form.append('files', file)
    form.append('reading', JSON.stringify(proof))
    form.append('version', String(result.detail.version))
    form.append('cartonIds', JSON.stringify(result.match.matched))
    form.append('note', note.trim())
    const response = await apiSendForm(`/api/v1/shipments/${result.detail.id}/deliver`, form)
    setBusy(false)
    if (response.status === 401) return onSessionLost()
    if (!response.ok) {
      setError(errorMessageOf(response))
      return onStale()
    }
    reset()
    onDelivered(deliveredMessage(response.data.delivered, response.data.returned))
  }

  const submitNumber = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void search(number)
  }

  if (!hasReady)
    return (
      <>
        <p className="ds-hint">Belum ada surat jalan Siap jalan.</p>
        <p className="sj-last">{lastText(lastDelivery)}</p>
      </>
    )

  const fileNames = progress?.names ?? result?.files.map(file => file.name).join(', ') ?? ''
  return (
    <>
      <div className="sj-file">
        <span className="sj-file-label">Surat jalan: PDF atau foto (PNG/JPG)</span>
        <label className={fileNames ? 'sj-drop has-file' : 'sj-drop'}>
          <Upload size={28} aria-hidden="true" />
          <span>
            <strong>{fileNames || 'Pilih atau tarik PDF / foto surat jalan ke sini'}</strong>
            <small>
              {fileNames
                ? 'Klik atau tarik berkas lain untuk mengganti'
                : 'PDF atau foto, sampai 5 file, masing-masing paling besar 10 MB. Dibaca di browser ini (foto lewat OCR), lalu disimpan di server sebagai bukti saat Update.'}
            </small>
          </span>
          <input key={inputKey} type="file" multiple accept={ACCEPT} aria-label="Pilih atau tarik PDF atau foto surat jalan" disabled={busy} onChange={pickFiles} />
        </label>
      </div>
      <form className="sj-number" onSubmit={submitNumber}>
        <label>
          Atau nomor surat jalan cetakan sistem
          <input value={number} autoComplete="off" placeholder={`SJ/${ownCode || 'KODE'}/MM-YYYY/NNN`} disabled={busy} onChange={event => setNumber(event.target.value)} />
        </label>
        <button type="submit" disabled={busy}>
          Cari
        </button>
      </form>
      {progress && (
        <p className="sj-ocr" role="status">
          {progress.percent === null ? 'Membaca surat jalan…' : `Membaca surat jalan… ${progress.percent}%`}
        </p>
      )}
      {error && (
        <p role="alert" className="sa-error">
          {error}
        </p>
      )}
      <SjResultView result={result} busy={busy} note={note} last={lastText(lastDelivery)} onNote={setNote} onCancel={reset} onUpdate={() => void update()} />
    </>
  )
}

export function ValidationPanel({ role, ...form }: ValidationPanelProps) {
  return (
    <section id="validasi" className="sop-panel ob-panel sj-check" aria-labelledby="sj-validasi-judul">
      <header>
        <h2 id="sj-validasi-judul">
          <FileCheck2 size={19} aria-hidden="true" />
          Validasi surat jalan
        </h2>
      </header>
      {role === 'admin' ? <ValidationForm {...form} /> : <p className="ds-hint sj-readonly">Lihat saja. Upload surat jalan dan Update dilakukan Admin produsen.</p>}
    </section>
  )
}
