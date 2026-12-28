'use client'

import { useCallback, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { mergeConfirmation } from '@/domain/sources/po-merge'
import { uploadSizeProblem } from '@/domain/sources/upload'
import type { SourceKind } from '@/domain/sources/versions'
import { apiSend, apiUpload, errorMessageOf } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import type { ImportReview } from '@/server/services/data-source-service'
import { ConfirmForm, ReviewDiffs } from './import-review'
import { chosenKeys, MergeReview, tabsText, withChoice, type MergeReviewData } from './merge-review'

export type AppliedImport = { version: number; added: number; changed: number }

type MergeChoice = { review: MergeReviewData; replace: ReadonlySet<string>; includeDeleted: boolean }

type Step = { kind: 'pick' } | { kind: 'review'; review: ImportReview } | ({ kind: 'merge' } & MergeChoice) | ({ kind: 'confirm' } & MergeChoice)

type ImportFlow = { busy: boolean; error: string; readFiles: (files: FileList | null) => void; panel: ReactNode }

const SAVE_LABEL = 'Setujui Perubahan'

const reviewFacts = (review: ImportReview): Array<[string, string]> => {
  const read: Array<[string, string]> = [
    ['Sumber', review.label],
    ['Baris terbaca', String(review.rowCount)],
  ]
  if (!review.tabs) return [...read, ['Dibanding versi sekarang', review.summary]]
  return [...read, ['Tab dibaca', tabsText(review.tabs)], ...(review.tabs.skipped.length > 0 ? [['Tab dilewati', review.tabs.skipped.join(', ')] as [string, string]] : [])]
}

export const useImportFlow = ({ source, onDone }: { source: SourceKind; onDone: (applied: AppliedImport) => void }): ImportFlow => {
  const router = useRouter()
  const [step, setStep] = useState<Step>({ kind: 'pick' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [password, setPassword] = useState('')
  const base = `/api/v1/data-sources/${source}/imports`

  const go = (next: Step) => {
    setStep(next)
    setError('')
    setPassword('')
  }

  const upload = async (file: File) => {
    const sizeProblem = uploadSizeProblem(file.size)
    if (sizeProblem) return setError(sizeProblem)
    setBusy(true)
    setError('')
    const result = await apiUpload(base, file)
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    const review: ImportReview = result.data.review
    go(review.merge ? { kind: 'merge', review: { ...review, merge: review.merge }, replace: new Set(), includeDeleted: false } : { kind: 'review', review })
  }

  const readFiles = (files: FileList | null) => {
    const file = files?.[0]
    if (!file || busy) return
    if (files.length > 1) return setError('Pilih satu file saja.')
    void upload(file)
  }

  const chooseConflict = useCallback((key: string, replaced: boolean) => setStep(current => (current.kind === 'merge' ? { ...current, replace: withChoice(current.replace, key, replaced) } : current)), [])

  const save = async (id: string, totals: { added: number; changed: number }, choice: { note: string; replace?: string[]; includeDeleted?: boolean }) => {
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, password, `${base}/${id}/apply`, { ...choice, note: choice.note.trim() || null })
    setBusy(false)
    if (result.kind === 'session-lost') return router.replace('/login')
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onDone({ version: result.data.source.active.n, added: totals.added, changed: totals.changed })
  }

  const panelOf = (): ReactNode => {
    if (step.kind === 'pick') return null
    if (step.kind === 'merge')
      return (
        <MergeReview
          review={step.review}
          replace={step.replace}
          includeDeleted={step.includeDeleted}
          busy={busy}
          onReplace={replace => setStep({ ...step, replace })}
          onIncludeDeleted={includeDeleted => setStep({ ...step, includeDeleted })}
          onChoose={chooseConflict}
          onCancel={() => go({ kind: 'pick' })}
          onContinue={() => go({ ...step, kind: 'confirm' })}
        />
      )
    const form = { title: 'Periksa impor', busy, error, password, onPassword: setPassword, saveLabel: SAVE_LABEL }
    if (step.kind === 'review')
      return (
        <ConfirmForm {...form} facts={reviewFacts(step.review)} problems={step.review.problems} warnings={step.review.warnings} onCancel={() => go({ kind: 'pick' })} onSave={note => void save(step.review.id, step.review.totals, { note })}>
          {!step.review.tabs && <ReviewDiffs diff={step.review} />}
        </ConfirmForm>
      )
    const { review, replace, includeDeleted } = step
    const { facts, problems, warnings, diff } = mergeConfirmation(review, replace, includeDeleted)
    return (
      <ConfirmForm {...form} facts={facts} problems={problems} warnings={warnings} onCancel={() => go({ ...step, kind: 'merge' })} onSave={note => void save(review.id, diff.totals, { note, replace: chosenKeys(review.merge, replace), includeDeleted })}>
        <ReviewDiffs diff={diff} />
      </ConfirmForm>
    )
  }

  return { busy, error, readFiles, panel: panelOf() }
}
