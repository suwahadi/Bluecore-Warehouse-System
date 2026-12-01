'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { documentNonce } from '@/components/workspace/document-nonce'
import { BATCH_SHEETS, batchSheetPlan, perSheet, slotPosition, type BatchSize, type SheetLayout } from '@/domain/po/batch-sheet'

export type BatchPrintJob = { size: BatchSize; layout: SheetLayout; startAt: number; labels: { bn: string; ed: string; count: number } | null }

type Sticker = { sheet: number; x: number; y: number; text: { bn: string; ed: string } | null; number: number }

const stickersOf = (job: BatchPrintJob): { sheets: number; stickers: Sticker[] } => {
  const sheet = BATCH_SHEETS[job.size]
  if (!job.labels) {
    const slots = Array.from({ length: perSheet(job.layout) }, (_, slot) => ({ sheet: 0, ...slotPosition(sheet, job.layout, slot), text: null, number: slot + 1 }))
    return { sheets: 1, stickers: slots }
  }
  const labels = job.labels
  const plan = batchSheetPlan(labels.count, job.startAt, sheet, job.layout)
  return { sheets: plan.sheets, stickers: plan.stickers.map(item => ({ sheet: item.sheet, x: item.x, y: item.y, text: { bn: labels.bn, ed: labels.ed }, number: item.slot + 1 })) }
}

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
    const sheet = BATCH_SHEETS[job.size].sheet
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
  const sheet = BATCH_SHEETS[job.size]
  const { sheets, stickers } = stickersOf(job)
  return createPortal(
    <div className="batch-print" aria-hidden="true">
      {Array.from({ length: sheets }, (_, page) => (
        <div key={page} className="tj-sheet" style={{ width: `${sheet.sheet.w}mm`, height: `${sheet.sheet.h}mm` }}>
          {stickers
            .filter(item => item.sheet === page)
            .map(item => (
              <div key={item.number} className={`batch-sticker ${item.text ? '' : 'is-test'}`} style={{ left: `${item.x}mm`, top: `${item.y}mm`, width: `${sheet.w}mm`, height: `${sheet.h}mm` }}>
                {item.text ? (
                  <span className="tj-text" style={{ fontSize: `${sheet.pt}pt` }}>
                    <span>BN:{item.text.bn}</span>
                    <span>ED:{item.text.ed}</span>
                  </span>
                ) : (
                  <span className="tj-no">{item.number}</span>
                )}
              </div>
            ))}
        </div>
      ))}
    </div>,
    document.body,
  )
}
