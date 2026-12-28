'use client'

import { useRef } from 'react'
import type { LucideIcon } from 'lucide-react'

type FilterOption = { value: string; label: string }

type FilterSelectProps = {
  icon: LucideIcon
  label: string
  value: string
  onChange: (value: string) => void
  options: FilterOption[]
  base?: string
  mark?: boolean
}

export function FilterSelect({ icon: Icon, label, value, onChange, options, base = '', mark = true }: FilterSelectProps) {
  const active = mark && value !== base
  const chosen = options.find(option => option.value === value)?.label ?? ''
  return (
    <label className={`fi-btn${active ? ' is-active' : ''}`} title={`${label}: ${chosen}`}>
      <Icon size={18} aria-hidden="true" />
      {active && <span className="fi-dot" />}
      <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

type FilterToggleProps = { icon: LucideIcon; label: string; on: boolean; onChange: (on: boolean) => void }

export function FilterToggle({ icon: Icon, label, on, onChange }: FilterToggleProps) {
  return (
    <span className={`fi-btn${on ? ' is-active' : ''}`}>
      <button type="button" aria-label={label} aria-pressed={on} title={label} onClick={() => onChange(!on)}>
        <Icon size={18} aria-hidden="true" />
      </button>
      {on && <span className="fi-dot" />}
    </span>
  )
}

const dateLabel = (value: string): string => new Date(`${value}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

type FilterDateProps = { icon: LucideIcon; label: string; value: string; onChange: (value: string) => void }

export function FilterDate({ icon: Icon, label, value, onChange }: FilterDateProps) {
  const input = useRef<HTMLInputElement>(null)
  const open = () => {
    const field = input.current
    if (!field) return
    try {
      field.showPicker()
    } catch {
      field.focus()
    }
  }
  return (
    <span className={`fi-btn fi-date${value ? ' is-active' : ''}`}>
      <button type="button" aria-label={value ? `${label}: ${dateLabel(value)}` : label} title={value ? `${label}: ${dateLabel(value)}` : label} onClick={open}>
        <Icon size={18} aria-hidden="true" />
      </button>
      {value && <span className="fi-dot" />}
      <input ref={input} type="date" tabIndex={-1} aria-hidden="true" value={value} onChange={event => onChange(event.target.value)} />
    </span>
  )
}

type FilterChipsProps = { chips: Array<{ key: string; label: string; onRemove: () => void }>; onClearAll: () => void }

export function FilterChips({ chips, onClearAll }: FilterChipsProps) {
  if (chips.length === 0) return null
  return (
    <div className="fi-chips" aria-label="Filter aktif">
      {chips.map(chip => (
        <button key={chip.key} type="button" className="fi-chip" aria-label={`Hapus filter ${chip.label}`} onClick={chip.onRemove}>
          {chip.label} <span aria-hidden="true">✕</span>
        </button>
      ))}
      {chips.length >= 2 && (
        <button type="button" className="fi-chip is-all" onClick={onClearAll}>
          Hapus semua
        </button>
      )}
    </div>
  )
}
