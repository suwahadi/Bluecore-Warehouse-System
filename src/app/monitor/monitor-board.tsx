'use client'

import { useState, type ReactNode } from 'react'
import { monitorRings, ringAria, ringArc, ringText, type MonitorRing, type MonitorRingKey, type MonitorStats } from '@/domain/po/overview'

export const MONITOR_FORMULAS = [
  ['Target Hari Ini', ' = kardus Siap jalan/Terkirim ÷ kardus PO yang deadline-nya hari ini atau sudah lewat (belum Terkirim semua).'],
  ['Produksi', ' = kardus target yang label batch-nya sudah dicetak ÷ kardus target.'],
  ['Packing', ' = kardus selesai packing hari ini ÷ (Siap packing + Dipacking).'],
  ['Siap jalan', ' = kardus Siap jalan ÷ kardus Selesai packing.'],
  ['Backlog', ' = kardus Siap jalan hari ini ÷ kardus yang belum Siap jalan.'],
] as const

const CARD_CLASS: Record<MonitorRingKey, string> = {
  target: 'mon-kpi mon-target mon-r29-target',
  produksi: 'mon-kpi mon-r29-card mon-tone-incoming',
  packing: 'mon-kpi mon-r29-card mon-tone-packing',
  siapJalan: 'mon-kpi mon-r29-card mon-tone-shipping',
  backlog: 'mon-kpi mon-r29-card mon-tone-return',
}

const idNumber = (value: number): string => value.toLocaleString('id-ID')

const pair = (value: number, total: number): string => `${idNumber(value)} / ${idNumber(total)}`

const caption = (key: MonitorRingKey, stats: MonitorStats): ReactNode => {
  if (key === 'target')
    return stats.target ? (
      <>
        <b>{pair(stats.targetDone, stats.target)}</b> kardus Siap jalan/Terkirim
      </>
    ) : (
      'Tidak ada kardus deadline hari ini'
    )
  if (key === 'produksi')
    return (
      <>
        <b>{pair(stats.targetBatch, stats.target)}</b>
        {` kardus target sudah label batch · ${idNumber(stats.produksiPo)} PO sedang diproduksi`}
      </>
    )
  if (key === 'packing')
    return (
      <>
        <b>{idNumber(stats.packedToday)}</b>
        {` selesai hari ini · ${idNumber(stats.ready + stats.packing)} Siap packing + Dipacking`}
      </>
    )
  if (key === 'siapJalan')
    return (
      <>
        <b>{pair(stats.siapJalan, stats.siapJalan + stats.toShip)}</b> kardus Selesai packing sudah Siap jalan
      </>
    )
  return (
    <>
      <b>{pair(stats.readyToday, stats.backlog)}</b> kardus Siap jalan hari ini
    </>
  )
}

export function MonitorCircle({ ring }: { ring: MonitorRing }) {
  const text = ringText(ring)
  const arc = ringArc(ring)
  return (
    <div className="mon-circle" role="img" aria-label={ringAria(ring)} data-long={text.length > 3 || undefined}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="mon-circle-track" cx="60" cy="60" r="52" strokeWidth="10" fill="none" />
        {arc > 0 && <circle className="mon-circle-fill" cx="60" cy="60" r="52" strokeWidth="10" fill="none" pathLength="100" strokeDasharray={`${arc} 100`} />}
      </svg>
      <strong aria-hidden="true">{text}</strong>
    </div>
  )
}

export function MonitorBoard({ stats }: { stats: MonitorStats }) {
  return (
    <section className="mon-stages mon-r29" aria-label="Target dan jumlah kardus per tahap">
      <div className="mon-r29-grid">
        {monitorRings(stats).map(ring => (
          <article key={ring.key} className={CARD_CLASS[ring.key]}>
            <h2>{ring.title}</h2>
            <MonitorCircle ring={ring} />
            <p className={ring.key === 'target' ? 'mon-r33-count' : undefined}>{caption(ring.key, stats)}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

export function MonitorLegend() {
  const [open, setOpen] = useState(false)
  return (
    <span className="mon-legend">
      <button type="button" className="mon-full mon-legend-btn" aria-expanded={open} aria-label="Legenda rumus Monitor" onClick={() => setOpen(value => !value)}>
        i
      </button>
      {open && (
        <span className="mon-legend-pop" role="dialog" aria-label="Rumus Monitor">
          <b>Rumus lingkaran</b>
          {MONITOR_FORMULAS.map(([title, rest]) => (
            <span key={title}>
              <b>{title}</b>
              {rest}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
