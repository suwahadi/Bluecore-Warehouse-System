import { formatDiffGrams, formatKg, formatKgShort } from '@/domain/packing/weight'
import type { CartonPacking } from '@/server/services/job-records'

export type PackingNote = { line: string; warn: { text: string; title: string } | null; manual: { title: string } | null }

export const packingNote = (packing: CartonPacking, formatTime: (iso: string) => string): PackingNote => {
  const confirmed = packing.confirmedAt ? formatTime(packing.confirmedAt) : ''
  const warn =
    packing.weightCheck === 'menyimpang' && packing.diffGrams !== null && packing.labelGrams !== null
      ? { text: `Berat menyimpang ${formatDiffGrams(packing.diffGrams)}`, title: `Berat label ${formatKg(packing.labelGrams)} · dikonfirmasi ${confirmed}` }
      : null
  return {
    line: `${packing.weightGrams === null ? '' : formatKgShort(packing.weightGrams)} · ${packing.at ? formatTime(packing.at) : ''}`,
    warn,
    manual: packing.weightCheck === 'manual' ? { title: `Dikonfirmasi ${confirmed}` } : null,
  }
}
