'use client'

import { useEffect, useRef } from 'react'
import { IssueTag } from '@/components/workspace/issue-tag'
import type { PackingCarton, PoCartonRow } from '@/server/services/packing-service'

const statusText = (status: PoCartonRow['status'], done: boolean, active: boolean): string => {
  if (done) return '✓ Selesai'
  if (active) return 'Sedang diisi'
  if (status === 'packing') return 'Dipacking'
  return status === 'belum' ? 'Label belum dicetak' : 'Siap packing'
}

export function PoCartonsPanel({ carton, scanned }: { carton: PackingCarton; scanned: number }) {
  const scroller = useRef<HTMLDivElement>(null)
  const rows = carton.poCartons.map(row => {
    const done = row.status === 'selesai' || row.status === 'terkirim'
    const active = row.index === carton.index
    return {
      ...row,
      done,
      active,
      count: done ? (row.scanned ?? row.qty) : active ? scanned : 0,
      text: statusText(row.status, done, active),
    }
  })
  const finished = rows.filter(row => row.done).length

  useEffect(() => {
    const box = scroller.current
    const active = box?.querySelector<HTMLElement>('tr.is-active')
    if (box && active) box.scrollTop = Math.max(0, active.offsetTop - box.clientHeight / 2)
  }, [carton.index, finished])

  return (
    <section className="obk-po-cartons" aria-label={`Kardus ${carton.number}`}>
      <h3>
        <span>
          List kardus PO saat ini
          <small>{carton.number}</small>
          <IssueTag issue={carton.issue} />
        </span>
        <b>{`${finished} / ${carton.total} selesai`}</b>
      </h3>
      <div className="obk-po-scroll" ref={scroller}>
        <table>
          <thead>
            <tr>
              <th scope="col">Kardus</th>
              <th scope="col">Status</th>
              <th scope="col">Qty</th>
            </tr>
          </thead>
          <tbody>
            {[...rows]
              .sort((a, b) => Number(b.done) - Number(a.done) || a.index - b.index)
              .map(row => (
                <tr key={row.index} className={`${row.done ? 'is-done' : ''} ${row.active ? 'is-active' : ''}`} aria-current={row.active ? 'true' : undefined}>
                  <td>{`${row.index} / ${carton.total}`}</td>
                  <td>{row.text}</td>
                  <td>{`${row.count} / ${row.qty}`}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
