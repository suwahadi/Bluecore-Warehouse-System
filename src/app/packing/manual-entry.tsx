'use client'

import { useState, type KeyboardEvent } from 'react'
import { Keyboard } from 'lucide-react'

const clearOnEscape = (reset: () => void) => (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key !== 'Escape') return
  event.preventDefault()
  reset()
  event.currentTarget.blur()
}

const blurActive = () => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined)

export function CartonEntry({ id, label, field, placeholder, onSubmit }: { id: string; label: string; field: string; placeholder: string; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('')
  const ready = text.trim() !== ''
  const reset = () => setText('')
  return (
    <form
      className="manual-entry kardus-entry"
      data-manual-entry
      onSubmit={event => {
        event.preventDefault()
        if (!ready) return
        onSubmit(text.trim())
        reset()
        blurActive()
      }}
    >
      <span className="kardus-entry-title">
        <Keyboard size={16} />
        {label}
      </span>
      <div>
        <label htmlFor={`${id}-text`}>
          <span>{field}</span>
          <input id={`${id}-text`} value={text} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={event => setText(event.target.value)} onKeyDown={clearOnEscape(reset)} />
        </label>
        <button type="submit" disabled={!ready}>
          Kirim
          <kbd>ENTER</kbd>
        </button>
      </div>
    </form>
  )
}

export function BarcodeEntry({ id, label, placeholder, onSubmit }: { id: string; label: string; placeholder: string; onSubmit: (text: string) => void }) {
  const [text, setText] = useState('')
  return (
    <form
      className="manual-entry"
      data-manual-entry
      onSubmit={event => {
        event.preventDefault()
        const value = text.trim().toUpperCase()
        if (!value) return
        setText('')
        onSubmit(value)
        blurActive()
      }}
    >
      <label htmlFor={id}>
        <Keyboard size={16} />
        {label}
      </label>
      <div>
        <input id={id} value={text} placeholder={placeholder} autoComplete="off" spellCheck={false} onChange={event => setText(event.target.value)} onKeyDown={clearOnEscape(() => setText(''))} />
        <button type="submit" disabled={!text.trim()}>
          Kirim
          <kbd>ENTER</kbd>
        </button>
      </div>
    </form>
  )
}
