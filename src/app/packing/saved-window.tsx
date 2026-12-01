'use client'

import { useEffect, useState } from 'react'
import { CircleCheck } from 'lucide-react'
import type { SavedWindow as Saved } from './station-reducer'

const COUNTDOWN = 3

export function SavedWindow({ saved, onDone }: { saved: Saved; onDone: () => void }) {
  const [left, setLeft] = useState(COUNTDOWN)

  useEffect(() => {
    if (saved.poDone) return
    const timer = setInterval(() => setLeft(current => current - 1), 1000)
    return () => clearInterval(timer)
  }, [saved.poDone])

  useEffect(() => {
    if (!saved.poDone && left <= 0) onDone()
  }, [left, saved.poDone, onDone])

  return (
    <div className="obk-done is-full" role="status">
      <CircleCheck size={72} aria-hidden="true" />
      <strong>{saved.title}</strong>
      <span>{saved.detail}</span>
      {saved.next && <b className="obk-next">{saved.next}</b>}
      {!saved.poDone && <em>{`Lanjut dalam ${Math.max(left, 0)} …`}</em>}
    </div>
  )
}
