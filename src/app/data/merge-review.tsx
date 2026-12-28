'use client'

import { memo } from 'react'
import type { TabReport } from '@/domain/sources/master-po'
import type { MergeConflictView, MergeView } from '@/domain/sources/po-merge'
import type { ImportReview } from '@/server/services/data-source-service'
import { SaveProblems } from './import-review'

export type MergeReviewData = ImportReview & { merge: MergeView }

type MergeReviewProps = {
  review: MergeReviewData
  replace: ReadonlySet<string>
  includeDeleted: boolean
  busy: boolean
  onReplace: (next: ReadonlySet<string>) => void
  onIncludeDeleted: (next: boolean) => void
  onChoose: (key: string, replaced: boolean) => void
  onCancel: () => void
  onContinue: () => void
}

export const tabsText = (tabs: TabReport): string => tabs.read.map(tab => `${tab.name} (${tab.orders} PO)`).join(', ')

export const chosenKeys = (merge: MergeView, replace: ReadonlySet<string>): string[] => merge.conflicts.filter(conflict => conflict.locked === null && replace.has(conflict.key)).map(conflict => conflict.key)

export const withChoice = (replace: ReadonlySet<string>, key: string, replaced: boolean): ReadonlySet<string> => {
  if (replace.has(key) === replaced) return replace
  const next = new Set(replace)
  if (replaced) next.add(key)
  else next.delete(key)
  return next
}

type ConflictRowProps = { conflict: MergeConflictView; index: number; replaced: boolean; busy: boolean; onChoose: (key: string, replaced: boolean) => void }

const ConflictRow = memo(function ConflictRow({ conflict, index, replaced, busy, onChoose }: ConflictRowProps) {
  return (
    <tr>
      <th scope="row">{conflict.number}</th>
      <td>
        {conflict.changes.map(change => (
          <small key={change.label}>
            {change.label}: {change.before} → {change.after}
          </small>
        ))}
        {conflict.locked && (
          <small className="ds-merge-lock" id={`kunci-${index}`}>
            {conflict.locked}
          </small>
        )}
        {conflict.notes.map(note => (
          <small key={note}>{note}</small>
        ))}
      </td>
      <td>
        <div role="radiogroup" aria-label={`Pilihan ${conflict.number}`}>
          <label>
            <input
              type="radio"
              name={`m-${index}`}
              checked={replaced}
              disabled={busy || conflict.locked !== null}
              aria-describedby={conflict.locked ? `kunci-${index}` : undefined}
              onChange={() => onChoose(conflict.key, true)}
            />{' '}
            Ganti
          </label>
          <label>
            <input type="radio" name={`m-${index}`} checked={!replaced} disabled={busy} onChange={() => onChoose(conflict.key, false)} /> Abaikan
          </label>
        </div>
      </td>
    </tr>
  )
})

type DeletedChoiceProps = { numbers: string[]; checked: boolean; busy: boolean; onChange: (checked: boolean) => void }

export function DeletedChoice({ numbers, checked, busy, onChange }: DeletedChoiceProps) {
  if (numbers.length === 0) return null
  return (
    <div className="ds-warn ds-deleted">
      <label>
        <input type="checkbox" checked={checked} disabled={busy} onChange={event => onChange(event.target.checked)} />
        <strong>{numbers.length} PO pernah dihapus, tambahkan lagi?</strong>
      </label>
      <p>{numbers.join(', ')}</p>
    </div>
  )
}

export function MergeReview({ review, replace, includeDeleted, busy, onReplace, onIncludeDeleted, onChoose, onCancel, onContinue }: MergeReviewProps) {
  const { merge } = review
  const chosen = chosenKeys(merge, replace).length
  return (
    <section className="ds-merge">
      <SaveProblems problems={review.problems} />
      <h3>Impor Master PO: menambah PO</h3>
      <p>
        {review.totals.added} PO baru akan ditambahkan. {merge.same} PO sama persis dilewati. PO yang tidak ada di file tetap dipakai.
      </p>
      {review.tabs && (
        <p className="ds-hint">
          Tab dibaca: {tabsText(review.tabs)}.{review.tabs.skipped.length > 0 && ` Tab lain dilewati: ${review.tabs.skipped.join(', ')}.`}
        </p>
      )}
      {merge.missingColumns.map(message => (
        <p key={message} className="ds-warn">
          {message}
        </p>
      ))}
      <DeletedChoice numbers={merge.deleted} checked={includeDeleted} busy={busy} onChange={onIncludeDeleted} />
      {merge.conflicts.length > 0 && (
        <>
          <p>
            <strong>{merge.conflicts.length} PO sudah ada dengan data berbeda.</strong> Pilih per PO, atau sekaligus:
          </p>
          <div className="ds-buttons ds-merge-all">
            <button type="button" disabled={busy} onClick={() => onReplace(new Set(merge.conflicts.filter(conflict => conflict.locked === null).map(conflict => conflict.key)))}>
              Ganti semua
            </button>
            <button type="button" disabled={busy} onClick={() => onReplace(new Set())}>
              Abaikan semua
            </button>
          </div>
          <div className="ds-scroll" role="region" aria-label="PO dengan data berbeda">
            <table>
              <thead>
                <tr>
                  <th scope="col">No. PO</th>
                  <th scope="col">Yang berbeda</th>
                  <th scope="col">Pilihan</th>
                </tr>
              </thead>
              <tbody>
                {merge.conflicts.map((conflict, index) => (
                  <ConflictRow key={conflict.key} conflict={conflict} index={index} replaced={conflict.locked === null && replace.has(conflict.key)} busy={busy} onChoose={onChoose} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="ds-buttons">
        {merge.conflicts.length > 0 && (
          <span className="ds-merge-count">
            {chosen} Ganti · {merge.conflicts.length - chosen} Abaikan
          </span>
        )}
        <button type="button" onClick={onCancel}>
          Batal
        </button>
        <button type="button" className="is-primary" disabled={busy} onClick={onContinue}>
          Lanjut periksa
        </button>
      </div>
    </section>
  )
}
