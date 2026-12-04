'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Maximize } from 'lucide-react'
import { Logo } from '@/components/logo'
import type { MonitorSnapshot } from '@/server/services/overview-service'
import { MonitorBoard, MonitorLegend } from './monitor-board'
import { fetchMonitor, MONITOR_REFRESH_MS, pollOutcome, updatedAtLabel } from './monitor-poll'

type Problem = 'error' | 'session' | null

const clockDate = (now: Date): string => now.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long' })

const clockTime = (now: Date): string => now.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour12: false }).replaceAll('.', ':')

const toggleFullscreen = (): void => {
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen().catch(() => undefined)
}

function MonitorClock() {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (!now) return <span className="mon-clock" aria-hidden="true" />
  return (
    <time className="mon-clock" dateTime={now.toISOString()}>
      <span className="mon-date">{clockDate(now)}</span>
      <span>{clockTime(now)}</span>
    </time>
  )
}

export function MonitorView({ initial }: { initial: MonitorSnapshot }) {
  const [snapshot, setSnapshot] = useState(initial)
  const [problem, setProblem] = useState<Problem>(null)

  useEffect(() => {
    let stopped = false
    let busy = false
    const refresh = async (): Promise<void> => {
      if (stopped || busy || document.visibilityState !== 'visible') return
      busy = true
      const result = await fetchMonitor()
      busy = false
      if (stopped) return
      const outcome = pollOutcome(result)
      if (outcome === 'ok') {
        setSnapshot(result.data as MonitorSnapshot)
        setProblem(null)
        return
      }
      if (outcome === 'session') {
        stopped = true
        clearInterval(timer)
      }
      setProblem(outcome)
    }
    const timer = setInterval(() => void refresh(), MONITOR_REFRESH_MS)
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return (
    <main className="monitor is-outbound">
      <header className="mon-head">
        <Link href="/" className="mon-back" aria-label="Kembali ke beranda">
          <ArrowLeft size={24} aria-hidden="true" />
        </Link>
        <Logo light />
        <div className="mon-title">
          <h1>{`Monitor kardus ${snapshot.producer}`}</h1>
          <div className="mon-title-meta">
            <p>{`Diperbarui pukul ${updatedAtLabel(snapshot.at)}`}</p>
          </div>
        </div>
        <MonitorClock />
        <MonitorLegend />
        <button type="button" className="mon-full" aria-label="Layar penuh" onClick={toggleFullscreen}>
          <Maximize size={24} aria-hidden="true" />
        </button>
      </header>
      {problem === 'error' && (
        <p className="mon-dispatch-warn mon-r33-error" role="alert">
          Server belum bisa dihubungi. Angka terakhir tetap tampil, Monitor mencoba lagi tiap 30 detik.
        </p>
      )}
      {problem === 'session' && (
        <p className="mon-dispatch-warn mon-r33-error" role="alert">
          {'Sesi Anda berakhir. Masuk lagi untuk melanjutkan Monitor. '}
          <Link href="/login">Masuk</Link>
        </p>
      )}
      <MonitorBoard stats={snapshot.stats} />
    </main>
  )
}
