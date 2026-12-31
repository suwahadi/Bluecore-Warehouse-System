'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { documentNonce } from '@/components/workspace/document-nonce'
import { BATCH_SHEETS, batchFontSize, batchPrintPages, type BatchSize, type CutMode, type SheetKind, type SheetLayout } from '@/domain/po/batch-sheet'

export type BatchPrintJob = { sheet: SheetKind; size: BatchSize; layout: SheetLayout; startAt: number; labels: { bn: string; ed: string; count: number } | null; cutMode: CutMode }

const CORNERS = ['is-tl', 'is-tr', 'is-bl', 'is-br'] as const

export function BatchPrint({ job, onDone }: { job: BatchPrintJob | null; onDone: () => void }) {
  const [mounted, setMounted] = useState(false)
  const done = useRef(onDone)

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    done.current = onDone
  }, [onDone])

  useEffect(() => {
    if (!mounted || !job) return
    let active = true
    const root = document.documentElement
    const sheet = BATCH_SHEETS[job.sheet][job.size].sheet
    const pageStyle = document.createElement('style')
    const finish = () => {
      if (!active) return
      active = false
      pageStyle.remove()
      delete root.dataset.print
      window.removeEventListener('afterprint', finish)
      done.current()
    }
    pageStyle.nonce = documentNonce(document)
    pageStyle.textContent = `@page{size:${sheet.w}mm ${sheet.h}mm;margin:0}`
    document.head.append(pageStyle)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!active) return
        root.dataset.print = 'batch'
        window.addEventListener('afterprint', finish)
        try {
          window.print()
        } finally {
          window.setTimeout(finish, 1500)
        }
      }),
    )
    return () => {
      active = false
      pageStyle.remove()
      delete root.dataset.print
      window.removeEventListener('afterprint', finish)
    }
  }, [mounted, job])

  if (!mounted || !job) return null
  const sheet = BATCH_SHEETS[job.sheet][job.size]
  const a3 = job.sheet === 'a3'
  const pages = batchPrintPages({ sheet, layout: job.layout, startAt: job.startAt, labels: job.labels, cutMode: job.cutMode, diecut: a3 })
  const box = (x: number, y: number) => ({ left: `${x}mm`, top: `${y}mm`, width: `${sheet.w}mm`, height: `${sheet.h}mm` })
  return createPortal(
    <div className="batch-print" aria-hidden="true">
      {pages.map((page, index) => (
        <div
          key={index}
          className={a3 ? `tj-sheet a3-sheet${page.kind === 'diecut' ? ' is-cut' : ''}` : 'tj-sheet'}
          data-page={a3 ? page.kind : undefined}
          style={{ width: `${sheet.sheet.w}mm`, height: `${sheet.sheet.h}mm` }}
        >
          {a3 &&
            CORNERS.map(corner => (
              <span key={corner} className={`a3-mark ${corner}`}>
                <i />
              </span>
            ))}
          {page.slots.map(item => (
            <div key={item.number} className={`batch-sticker ${item.text ? '' : 'is-test'}`} style={box(item.x, item.y)}>
              {item.text ? (
                <span className="tj-text" style={{ fontSize: `${batchFontSize(sheet, item.text.bn)}pt` }}>
                  <span>BN:{item.text.bn}</span>
                  <span>ED:{item.text.ed}</span>
                </span>
              ) : (
                <span className="tj-no">{item.number}</span>
              )}
            </div>
          ))}
          {page.cuts.map((cut, slot) => (
            <div key={slot} className="cut-box" style={box(cut.x, cut.y)} />
          ))}
          {page.kind === 'diecut' && <span className="a3-cut-name">CutContour</span>}
        </div>
      ))}
    </div>,
    document.body,
  )
}
