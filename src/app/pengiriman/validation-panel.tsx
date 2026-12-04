'use client'

import { useEffect, useState, type ChangeEvent } from 'react'
import { FileCheck2, Upload, X } from 'lucide-react'
import type { Role } from '@/domain/roles'
import { pickEvidence } from '@/domain/shipping/evidence'
import { deliveredMessage, type ShipmentDetail, type ShipmentRow } from '@/domain/shipping/shipment'
import { apiGet, apiSendForm, errorMessageOf } from '@/lib/api-client'
import { formatDeliveryTime, formatFileSize } from '@/lib/format'
import { CartonChecklist, CheckSummary, openCartonIds } from './carton-checklist'

const ACCEPT = 'application/pdf,.pdf,image/png,image/jpeg,.png,.jpg,.jpeg'

const optionText = (row: ShipmentRow): string => [row.number, row.batch, `${row.cartons.open} kardus`].filter(Boolean).join(' · ')

const lastText = (last: { at: string; by: string } | null): string => (last ? `Terakhir diupdate ${formatDeliveryTime(last.at)} oleh ${last.by}` : 'Belum pernah diupdate')

type Loaded = { detail: ShipmentDetail; checked: Set<string> }

export const readyRowOf = (rows: readonly ShipmentRow[], selectedId: string): ShipmentRow | null => rows.find(row => row.id === selectedId && row.status === 'siap_jalan') ?? null

export const freshDetail = <T extends { detail: { id: string; version: number } }>(loaded: T | null, row: ShipmentRow | null): T | null =>
  loaded && row && loaded.detail.id === row.id && loaded.detail.version === row.version ? loaded : null

type ValidationPanelProps = {
  role: Role
  rows: ShipmentRow[]
  lastDelivery: { at: string; by: string } | null
  selectedId: string
  onSelect: (id: string) => void
  onDelivered: (message: string) => void
  onSessionLost: () => void
  onStale: () => void
}

function ValidationForm({ rows, lastDelivery, selectedId, onSelect, onDelivered, onSessionLost, onStale }: Omit<ValidationPanelProps, 'role'>) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errorFor, setErrorFor] = useState('')
  const ready = rows.filter(row => row.status === 'siap_jalan')
  const selected = readyRowOf(rows, selectedId)
  const activeId = selected?.id ?? ''
  const activeVersion = selected?.version ?? 0
  const current = freshDetail(loaded, selected)

  if (errorFor !== activeId) {
    setErrorFor(activeId)
    setError('')
  }

  useEffect(() => {
    if (!activeId) return
    let active = true
    void apiGet(`/api/v1/shipments/${activeId}`).then(result => {
      if (!active) return
      if (result.status === 401) return onSessionLost()
      if (!result.ok) return setError(errorMessageOf(result))
      const detail: ShipmentDetail = result.data.shipment
      setLoaded({ detail, checked: new Set(openCartonIds(detail)) })
      if (detail.version !== activeVersion) onStale()
    })
    return () => {
      active = false
    }
  }, [activeId, activeVersion, onSessionLost, onStale])

  const reset = () => {
    setFiles([])
    setNote('')
    setError('')
    onSelect('')
  }

  const addFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = pickEvidence(files, [...(event.target.files ?? [])])
    event.target.value = ''
    setError(picked.error)
    setFiles(picked.files)
  }

  const update = async () => {
    if (!current || busy) return
    setBusy(true)
    setError('')
    const form = new FormData()
    for (const file of files) form.append('files', file)
    form.append('version', String(current.detail.version))
    form.append('cartonIds', JSON.stringify([...current.checked]))
    form.append('note', note.trim())
    const result = await apiSendForm(`/api/v1/shipments/${current.detail.id}/deliver`, form)
    setBusy(false)
    if (result.status === 401) return onSessionLost()
    if (!result.ok) {
      setError(errorMessageOf(result))
      return onStale()
    }
    reset()
    onDelivered(deliveredMessage(result.data.delivered, result.data.returned))
  }

  if (ready.length === 0)
    return (
      <>
        <p className="ds-hint">Belum ada surat jalan Siap jalan.</p>
        <p className="sj-last">{lastText(lastDelivery)}</p>
      </>
    )

  const checkedCount = current ? current.checked.size : 0
  return (
    <>
      <label className="sj-batch-date">
        Surat jalan
        <select value={activeId} disabled={busy} onChange={event => onSelect(event.target.value)}>
          <option value="">Pilih surat jalan</option>
          {ready.map(row => (
            <option key={row.id} value={row.id}>
              {optionText(row)}
            </option>
          ))}
        </select>
      </label>
      <div className="sj-file">
        <span className="sj-file-label">Surat jalan bertanda tangan: PDF atau foto (PNG/JPG)</span>
        <label className={files.length > 0 ? 'sj-drop has-file' : 'sj-drop'}>
          <Upload size={28} aria-hidden="true" />
          <span>
            <strong>Pilih atau tarik PDF / foto surat jalan ke sini</strong>
            <small>PDF atau foto, sampai 5 file, masing-masing paling besar 10 MB. Foto semua halaman bila surat jalan lebih dari satu halaman. Disimpan di server sebagai bukti serah-terima.</small>
          </span>
          <input type="file" multiple accept={ACCEPT} aria-label="Pilih atau tarik PDF atau foto surat jalan" disabled={busy} onChange={addFiles} />
        </label>
        {files.length > 0 && (
          <ul className="sj-files">
            {files.map((file, at) => (
              <li key={`${file.name}-${at}`}>
                <span>{file.name}</span>
                <small>{formatFileSize(file.size)}</small>
                <button type="button" aria-label={`Keluarkan ${file.name}`} disabled={busy} onClick={() => setFiles(current => current.filter((_, index) => index !== at))}>
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {error && (
        <p role="alert" className="sa-error">
          {error}
        </p>
      )}
      {activeId && !current && !error && (
        <p className="ds-hint" role="status">
          Memuat surat jalan…
        </p>
      )}
      {current ? (
        <>
          <CartonChecklist detail={current.detail} checked={current.checked} disabled={busy} onChange={checked => setLoaded({ detail: current.detail, checked })} />
          <CheckSummary detail={current.detail} checked={current.checked} />
          <label className="sj-update-note">
            Catatan (opsional, tampil di riwayat)
            <input value={note} maxLength={300} autoComplete="off" placeholder="Mis. 1 kardus penyok, diterima" onChange={event => setNote(event.target.value)} />
          </label>
          <div className="ds-buttons">
            <button type="button" disabled={busy} onClick={reset}>
              Batal
            </button>
            <button type="button" className="is-primary" disabled={busy || files.length === 0 || checkedCount === 0} onClick={() => void update()}>
              <FileCheck2 size={16} aria-hidden="true" />
              {busy ? 'Menyimpan…' : `Update (${checkedCount} kardus)`}
            </button>
          </div>
          <p className="sj-last">{lastText(lastDelivery)}</p>
        </>
      ) : (
        <p className="sj-last">{lastText(lastDelivery)}</p>
      )}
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
