'use client'

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CircleAlert, KeyRound } from 'lucide-react'
import type { DiffView } from '@/domain/sources/versions'

export function SaveProblems({ problems, className }: { problems: string[]; className?: string }) {
  const banner = useRef<HTMLDivElement>(null)
  const shown = problems.join('\n')
  useEffect(() => {
    if (shown) banner.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [shown])
  if (problems.length === 0) return null
  return (
    <div ref={banner} role="alert" className={`sa-error save-problems${className ? ` ${className}` : ''}`}>
      <p className="save-problems-title">
        <CircleAlert size={24} aria-hidden="true" />
        Perubahan Belum Bisa Disimpan
      </p>
      <ul>
        {problems.map(problem => (
          <li key={problem}>{problem}</li>
        ))}
      </ul>
    </div>
  )
}

type ConfirmFormProps = {
  title: string
  facts: Array<[string, string]>
  children?: ReactNode
  problems: string[]
  warnings: string[]
  busy: boolean
  error: string
  password: string
  onPassword: (password: string) => void
  onCancel: () => void
  onSave: (note: string) => void
  noteLabel?: string
  noteRequired?: boolean
  passwordLabel?: string
  cancelLabel?: string
  saveLabel?: string
  username?: string
}

export function ConfirmForm({ title, facts, children, problems, warnings, busy, error, password, onPassword, onCancel, onSave, noteLabel = 'Catatan (opsional)', noteRequired = false, passwordLabel = 'Password superadmin', cancelLabel = 'Batal', saveLabel = 'Simpan perubahan', username }: ConfirmFormProps) {
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState('')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy || problems.length > 0) return
    if (noteRequired && note.trim().length < 3) return setNoteError('Isi alasan perubahan.')
    setNoteError('')
    onSave(note)
  }
  return (
    <form className="ds-confirm" onSubmit={submit}>
      {username !== undefined && <input type="text" name="username" autoComplete="username" value={username} readOnly hidden aria-hidden="true" tabIndex={-1} />}
      <SaveProblems problems={problems} />
      <h3>{title}</h3>
      <dl>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {children}
      {warnings.length > 0 && (
        <div className="ds-warn">
          <strong>Perlu diperhatikan</strong>
          <ul>
            {warnings.map(warning => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      {problems.length === 0 && (
        <>
          <label>
            {noteLabel}
            <input value={note} maxLength={200} autoComplete="off" placeholder="Alasan perubahan" onChange={event => setNote(event.target.value)} />
          </label>
          <label>
            {passwordLabel}
            <input type="password" autoComplete="current-password" autoFocus value={password} onChange={event => onPassword(event.target.value)} />
          </label>
        </>
      )}
      {(noteError || error) && (
        <p role="alert" className="op-error-text">
          {noteError || error}
        </p>
      )}
      <div className="ds-buttons">
        <button type="button" onClick={onCancel}>
          {cancelLabel}
        </button>
        {problems.length === 0 && (
          <button type="submit" className="is-primary" disabled={busy || !password}>
            <KeyRound size={16} aria-hidden="true" />
            {busy ? 'Menyimpan…' : saveLabel}
          </button>
        )}
      </div>
    </form>
  )
}

const DIFF_GROUPS = [
  { key: 'added', label: 'baru', tone: 'is-ready' },
  { key: 'changed', label: 'berubah', tone: '' },
  { key: 'removed', label: 'hilang', tone: 'is-attention' },
] as const

export function ReviewDiffs({ diff }: { diff: DiffView }) {
  const groups = DIFF_GROUPS.map(group => ({ ...group, total: diff.totals[group.key], rows: group.key === 'changed' ? diff.changed.map(row => ({ key: row.key, text: `${row.label}: ${row.before} → ${row.after}` })) : diff[group.key].map(row => ({ key: row.key, text: row.label })) })).filter(
    group => group.total > 0,
  )
  if (groups.length === 0) return null
  return (
    <div className="ds-diffs">
      {groups.map(group => (
        <details key={group.key} className={`ds-diff ${group.tone}`}>
          <summary>
            {group.total} {group.label}
          </summary>
          <ul>
            {group.rows.map(row => (
              <li key={row.key}>{row.text}</li>
            ))}
            {group.total > group.rows.length && <li>{group.total - group.rows.length} baris lain tidak ditampilkan.</li>}
          </ul>
        </details>
      ))}
    </div>
  )
}
