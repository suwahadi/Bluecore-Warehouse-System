'use client'

import type { Sop, SopId } from '@/domain/sop/catalog'

type SopPickerProps = { sops: readonly Sop[]; value: SopId; onChange: (id: SopId) => void }

export function SopPicker({ sops, value, onChange }: SopPickerProps) {
  return (
    <div className="sop-picker" role="group" aria-label="Pilih SOP">
      {sops.map(sop => (
        <button key={sop.id} type="button" aria-pressed={value === sop.id} onClick={() => onChange(sop.id)}>
          {sop.title}
          {!sop.ready && <small>Belum ada</small>}
        </button>
      ))}
    </div>
  )
}
