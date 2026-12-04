'use client'

import { CircleAlert } from 'lucide-react'
import { checkSummary, type ShipmentDetail } from '@/domain/shipping/shipment'

export const openCartonIds = (detail: ShipmentDetail): string[] => detail.pos.flatMap(po => po.cartons.filter(carton => carton.state === 'dicetak').map(carton => carton.id))

export function CheckSummary({ detail, checked }: { detail: ShipmentDetail; checked: ReadonlySet<string> }) {
  const summary = checkSummary(detail, checked)
  return (
    <>
      <p className="sj-count">{`${summary.checked} dari ${summary.total} kardus dicentang.`}</p>
      {summary.missing.length > 0 && (
        <p className="sj-missing">
          <CircleAlert size={16} aria-hidden="true" />
          {`Tidak dicentang (${summary.missing.length}): ${summary.missing.join(', ')}. Kardus ini kembali ke Selesai packing dan bisa masuk surat jalan berikutnya.`}
        </p>
      )}
    </>
  )
}

type CartonChecklistProps = { detail: ShipmentDetail; checked: ReadonlySet<string>; disabled: boolean; onChange: (next: Set<string>) => void }

export function CartonChecklist({ detail, checked, disabled, onChange }: CartonChecklistProps) {
  const toggle = (id: string, on: boolean) => {
    const next = new Set(checked)
    if (on) next.add(id)
    else next.delete(id)
    onChange(next)
  }
  return (
    <>
      <div className="ds-buttons">
        <button type="button" disabled={disabled} onClick={() => onChange(new Set(openCartonIds(detail)))}>
          Centang semua
        </button>
        <button type="button" disabled={disabled} onClick={() => onChange(new Set())}>
          Kosongkan
        </button>
      </div>
      {detail.pos.map(po => {
        const cartons = po.cartons.filter(carton => carton.state === 'dicetak').sort((a, b) => a.index - b.index)
        if (cartons.length === 0) return null
        return (
          <div key={po.number} className="sj-po">
            <h3>
              {po.number}
              <small>{`${po.product} ${po.variant}`}</small>
            </h3>
            <ul>
              {cartons.map(carton => (
                <li key={carton.id} className={checked.has(carton.id) ? 'is-ok' : undefined}>
                  <label>
                    <input type="checkbox" checked={checked.has(carton.id)} disabled={disabled} onChange={event => toggle(carton.id, event.target.checked)} />
                    <strong>{`Kardus ${carton.index}/${po.total}`}</strong>
                    <small className="ob-code">{carton.code}</small>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </>
  )
}
