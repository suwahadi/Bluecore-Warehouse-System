'use client'

import { useEffect, useRef, useState } from 'react'
import { Columns3 } from 'lucide-react'
import { sameKeys } from './data-sheet-logic'

type ColumnMenuProps = {
  columns: Array<{ key: string; label: string }>
  hidden: string[]
  defaults: string[]
  onChange: (hidden: string[]) => void
}

export function ColumnMenu({ columns, hidden, defaults, onChange }: ColumnMenuProps) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const shown = columns.length - hidden.length

  useEffect(() => {
    if (!open) return
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div className="po-columns" ref={root}>
      <button
        type="button"
        className={`fi-btn${sameKeys(hidden, defaults) ? '' : ' is-active'}`}
        title={`Kolom yang tampil (${shown}/${columns.length})`}
        aria-label={`Kolom yang tampil, ${shown} dari ${columns.length}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(value => !value)}
      >
        <Columns3 size={18} aria-hidden="true" />
      </button>
      {open && (
        <fieldset className="po-columns-menu">
          <legend>Kolom yang tampil</legend>
          {columns.map(column => {
            const visible = !hidden.includes(column.key)
            return (
              <label key={column.key}>
                <input type="checkbox" checked={visible} disabled={visible && shown === 1} onChange={() => onChange(visible ? [...hidden, column.key] : hidden.filter(key => key !== column.key))} />
                {column.label}
              </label>
            )
          })}
          <div>
            <button type="button" onClick={() => onChange([])}>
              Tampilkan semua
            </button>
            <button type="button" onClick={() => onChange(defaults)}>
              Kembali ke default
            </button>
          </div>
        </fieldset>
      )}
    </div>
  )
}
