'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Info } from 'lucide-react'
import { LEGEND_TERMS } from './legend-terms'

function InfoTip({ term, tip }: { term: string; tip: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLSpanElement>(null)
  const pop = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!open) return
    const anchor = root.current?.getBoundingClientRect()
    if (anchor && pop.current) {
      pop.current.style.setProperty('left', `${Math.min(anchor.right + 8, window.innerWidth - 296)}px`)
      pop.current.style.setProperty('top', `${anchor.top + anchor.height / 2}px`)
    }
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  return (
    <span ref={root} className="info-tip" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="info-tip-button"
        aria-label={`Info: ${term}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={event => {
          event.stopPropagation()
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={event => {
          if (event.key !== 'Escape') return
          event.stopPropagation()
          setOpen(false)
        }}
      >
        <Info size={14} aria-hidden="true" />
      </button>
      {open && (
        <span ref={pop} role="tooltip" id={id} className="info-tip-pop">
          <b>{term}</b>
          {tip}
        </span>
      )}
    </span>
  )
}

export function SidebarLegend() {
  return (
    <section className="side-legend" aria-label="Legenda istilah">
      <p className="side-legend-title">LEGENDA</p>
      <ul>
        {LEGEND_TERMS.map(item => (
          <li key={item.term}>
            <span>{item.term}</span>
            <InfoTip term={item.term} tip={item.tip} />
          </li>
        ))}
      </ul>
    </section>
  )
}
