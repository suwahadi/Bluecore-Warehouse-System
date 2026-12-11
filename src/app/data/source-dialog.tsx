'use client'

import { useCallback, useRef, useState, type ChangeEvent } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, FileUp, History, ShieldCheck, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/workspace/toast'
import { mergeConfirmation } from '@/domain/sources/po-merge'
import { uploadSizeProblem } from '@/domain/sources/upload'
import type { DiffRow } from '@/domain/sources/versions'
import { apiGet, apiSend, apiUpload, errorMessageOf } from '@/lib/api-client'
import { formatDateTime } from '@/lib/format'
import type { HistoryEntry, ImportReview, RestorePreview, SourceSummary, VersionView } from '@/server/services/data-source-service'
import { confirmAndSave } from '@/lib/confirm-save'
import { ConfirmForm, ReviewDiffs } from './import-review'
import { chosenKeys, MergeReview, tabsText, withChoice, type MergeReviewData } from './merge-review'

type SourceDialogProps = { source: SourceSummary; versions: VersionView[]; history: HistoryEntry[]; onClose: () => void }

type View =
  | { kind: 'manage' }
  | { kind: 'review'; review: ImportReview }
  | { kind: 'merge'; review: MergeReviewData; replace: ReadonlySet<string> }
  | { kind: 'confirm'; review: MergeReviewData; replace: ReadonlySet<string> }
  | { kind: 'rows'; version: VersionView; rows: DiffRow[] }
  | { kind: 'restore'; version: VersionView; preview: RestorePreview }

const ORIGIN_LABEL = { impor: 'Impor file', aplikasi: 'Diubah di aplikasi', pulihkan: 'Pulihkan versi' } as const

const IMPORT_SAVE_LABEL = 'Setujui Perubahan'

const reviewFacts = (review: ImportReview): Array<[string, string]> => {
  const read: Array<[string, string]> = [
    ['Sumber', review.label],
    ['Baris terbaca', String(review.rowCount)],
  ]
  if (!review.tabs) return [...read, ['Dibanding versi sekarang', review.summary]]
  return [...read, ['Tab dibaca', tabsText(review.tabs)], ...(review.tabs.skipped.length > 0 ? [['Tab dilewati', review.tabs.skipped.join(', ')] as [string, string]] : [])]
}

export function SourceDialog({ source, versions, history, onClose }: SourceDialogProps) {
  const router = useRouter()
  const notify = useToast()
  const fileInput = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<View>({ kind: 'manage' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const base = `/api/v1/data-sources/${source.source}`

  const back = () => {
    setView({ kind: 'manage' })
    setError('')
    setPassword('')
  }

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy) return
    const sizeProblem = uploadSizeProblem(file.size)
    if (sizeProblem) return setError(sizeProblem)
    setBusy(true)
    setError('')
    const result = await apiUpload(`${base}/imports`, file)
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    const review: ImportReview = result.data.review
    setView(review.merge ? { kind: 'merge', review: { ...review, merge: review.merge }, replace: new Set() } : { kind: 'review', review })
  }

  const chooseConflict = useCallback((key: string, replaced: boolean) => setView(current => (current.kind === 'merge' ? { ...current, replace: withChoice(current.replace, key, replaced) } : current)), [])

  const toMerge = (review: MergeReviewData, replace: ReadonlySet<string>) => {
    setView({ kind: 'merge', review, replace })
    setError('')
    setPassword('')
  }

  const showRows = async (version: VersionView) => {
    setBusy(true)
    setError('')
    const result = await apiGet(`${base}/versions/${version.n}`)
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    setView({ kind: 'rows', version, rows: result.data.rows })
  }

  const previewRestore = async (version: VersionView) => {
    setBusy(true)
    setError('')
    const result = await apiGet(`${base}/versions/${version.n}/restore`)
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    setView({ kind: 'restore', version, preview: result.data.preview })
  }

  const save = async (path: string, note: string, replace?: string[]) => {
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, path, { note: note.trim() || null, ...(replace ? { replace } : {}) })
    setBusy(false)
    if (result.kind === 'session-lost') return router.replace('/login')
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    notify(`${source.name} versi ${result.data.source.active.n} dipakai.`)
    onClose()
    router.refresh()
  }

  const confirmation = view.kind === 'confirm' ? mergeConfirmation(view.review, view.replace) : null

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog" showCloseButton={false} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>{source.name}</DialogTitle>
          <DialogDescription>
            {source.use}. File acuan: {source.file}.
          </DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={18} aria-hidden="true" />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          {view.kind === 'manage' && (
            <>
              <section>
                <h3>
                  <FileUp size={18} aria-hidden="true" />
                  Impor file
                </h3>
                <div className="ds-buttons">
                  <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
                    <FileUp size={16} aria-hidden="true" />
                    {busy ? 'Membaca file…' : 'Pilih file'}
                  </button>
                  <span className="ds-hint">.xlsx, .xlsm, atau .csv, paling besar 80 MB</span>
                </div>
                <input ref={fileInput} hidden aria-label={`File ${source.name}`} accept=".xlsx,.xlsm,.csv" type="file" onChange={pickFile} />
                {source.source === 'po' && <p className="ds-hint">Master PO berisi harga. Kolom harga tidak dibaca dan tidak disimpan.</p>}
                {error && (
                  <p role="alert" className="op-error-text">
                    {error}
                  </p>
                )}
              </section>
              <section>
                <h3>
                  <History size={18} aria-hidden="true" />
                  Versi ({versions.length})
                </h3>
                {versions.length === 0 ? (
                  <p className="ds-hint">Belum ada versi. Impor file untuk membuat versi pertama.</p>
                ) : (
                  <div className="ds-scroll" role="region" aria-label="Daftar versi">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Versi</th>
                          <th scope="col">Waktu</th>
                          <th scope="col">Oleh</th>
                          <th scope="col">Asal</th>
                          <th scope="col">Perubahan</th>
                          <th scope="col">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {versions.map(version => (
                          <tr key={version.n}>
                            <th scope="row">
                              {version.n}
                              {version.active && <span className="ds-tag">Dipakai</span>}
                            </th>
                            <td>{formatDateTime(version.createdAt)}</td>
                            <td>{version.createdBy}</td>
                            <td>
                              {ORIGIN_LABEL[version.origin]}
                              <small>{version.label}</small>
                            </td>
                            <td>{version.summary}</td>
                            <td>
                              <div className="ds-buttons">
                                <button type="button" disabled={busy} aria-label={`Lihat isi versi ${version.n}`} onClick={() => showRows(version)}>
                                  Lihat
                                </button>
                                {!version.active && (
                                  <button type="button" disabled={busy} aria-label={`Pulihkan versi ${version.n}`} onClick={() => previewRestore(version)}>
                                    Pulihkan
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section>
                <h3>
                  <ShieldCheck size={18} aria-hidden="true" />
                  Riwayat sumber ini ({history.length})
                </h3>
                {history.length === 0 ? (
                  <p className="ds-hint">Belum ada perubahan.</p>
                ) : (
                  <ul className="ds-history">
                    {history.map(entry => (
                      <li key={entry.n}>
                        <strong>
                          {formatDateTime(entry.createdAt)} · {entry.createdBy}
                        </strong>
                        <span>
                          {ORIGIN_LABEL[entry.origin]} versi {entry.n}: {entry.summary}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
          {view.kind === 'merge' && (
            <MergeReview review={view.review} replace={view.replace} busy={busy} onReplace={replace => setView({ ...view, replace })} onChoose={chooseConflict} onCancel={back} onContinue={() => setView({ kind: 'confirm', review: view.review, replace: view.replace })} />
          )}
          {view.kind === 'confirm' && confirmation && (
            <ConfirmForm
              title="Periksa impor"
              facts={confirmation.facts}
              problems={confirmation.problems}
              warnings={confirmation.warnings}
              busy={busy}
              error={error}
              password={password}
              onPassword={setPassword}
              onCancel={() => toMerge(view.review, view.replace)}
              onSave={note => save(`${base}/imports/${view.review.id}/apply`, note, chosenKeys(view.review.merge, view.replace))}
              saveLabel={IMPORT_SAVE_LABEL}
            >
              <ReviewDiffs diff={confirmation.diff} />
            </ConfirmForm>
          )}
          {view.kind === 'review' && (
            <ConfirmForm
              title="Periksa impor"
              facts={reviewFacts(view.review)}
              problems={view.review.problems}
              warnings={view.review.warnings}
              busy={busy}
              error={error}
              password={password}
              onPassword={setPassword}
              onCancel={back}
              onSave={note => save(`${base}/imports/${view.review.id}/apply`, note)}
              saveLabel={IMPORT_SAVE_LABEL}
            >
              {!view.review.tabs && <ReviewDiffs diff={view.review} />}
            </ConfirmForm>
          )}
          {view.kind === 'restore' && (
            <ConfirmForm
              title={`Pulihkan versi ${view.version.n}`}
              facts={[
                ['Versi', `${view.version.n} · ${view.version.label}`],
                ['Dibuat', `${formatDateTime(view.version.createdAt)} · ${view.version.createdBy}`],
                ['Dibanding versi sekarang', view.preview.summary],
                ['Hasil', `Isinya disalin menjadi versi baru yang dipakai sistem`],
              ]}
              problems={view.preview.problems}
              warnings={view.preview.warnings}
              busy={busy}
              error={error}
              password={password}
              onPassword={setPassword}
              onCancel={back}
              onSave={note => save(`${base}/versions/${view.version.n}/restore`, note)}
            >
              <ReviewDiffs diff={view.preview} />
            </ConfirmForm>
          )}
          {view.kind === 'rows' && (
            <section className="ds-view">
              <header>
                <h3>
                  Versi {view.version.n} · {view.rows.length} baris
                </h3>
                <button type="button" onClick={back}>
                  <ArrowLeft size={16} aria-hidden="true" />
                  Kembali
                </button>
              </header>
              <div className="ds-scroll" role="region" aria-label={`Isi versi ${view.version.n}`}>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Baris</th>
                      <th scope="col">Isi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.rows.map(row => (
                      <tr key={row.key}>
                        <td>{row.label}</td>
                        <td>{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
