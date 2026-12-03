'use client'

import type { TabReport } from '@/domain/sources/master-po'
import type { MergeView } from '@/domain/sources/po-merge'
import type { ImportReview } from '@/server/services/data-source-service'
import { SaveProblems } from './import-review'

export type MergeReviewData = ImportReview & { merge: MergeView }

type MergeReviewProps = {
  review: MergeReviewData
  replace: ReadonlySet<string>
  busy: boolean
  onReplace: (next: ReadonlySet<string>) => void
  onCancel: () => void
  onContinue: () => void
}

export const tabsText = (tabs: TabReport): string => tabs.read.map(tab => `${tab.name} (${tab.orders} PO)`).join(', ')

export const chosenKeys = (merge: MergeView, replace: ReadonlySet<string>): string[] => merge.conflicts.filter(conflict => conflict.locked === null && replace.has(conflict.key)).map(conflict => conflict.key)

export function MergeReview({ review, replace, busy, onReplace, onCancel, onContinue }: MergeReviewProps) {
  const { merge } = review
  const chosen = chosenKeys(merge, replace).length
  const choose = (key: string, replaced: boolean) => {
    const next = new Set(replace)
    if (replaced) next.add(key)
    else next.delete(key)
    onReplace(next)
  }
  return (
    <section className="ds-merge">
      <h3>Impor Master PO: menambah PO</h3>
      <p>
        {review.totals.added} PO baru akan ditambahkan. {merge.same} PO sama persis dilewati. PO yang tidak ada di file tetap dipakai.
      </p>
      {review.tabs && (
        <p className="ds-hint">
          Tab dibaca: {tabsText(review.tabs)}.{review.tabs.skipped.length > 0 && ` Tab lain dilewati: ${review.tabs.skipped.join(', ')}.`}
        </p>
      )}
      <SaveProblems problems={review.problems} />
      {merge.missingColumns.map(message => (
        <p key={message} className="ds-warn">
          {message}
        </p>
      ))}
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
                {merge.conflicts.map((conflict, index) => {
                  const replaced = conflict.locked === null && replace.has(conflict.key)
                  return (
                    <tr key={conflict.key}>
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
                              onChange={() => choose(conflict.key, true)}
                            />{' '}
                            Ganti
                          </label>
                          <label>
                            <input type="radio" name={`m-${index}`} checked={!replaced} disabled={busy} onChange={() => choose(conflict.key, false)} /> Abaikan
                          </label>
                        </div>
                      </td>
                    </tr>
                  )
                })}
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
