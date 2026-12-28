export type LabelRun = { year: number; batch: number; suffix: number }

export const MAX_BATCH = 99
export const BATCHES_USED_UP = 'Nomor PO ini sudah memakai 99 urutan batch. Buat PO dengan nomor baru.'

type LabelRunInput = { issue: number; lots: number; usedBatches: readonly number[]; usedSuffixes: readonly number[] }

export const chooseLabelRun = ({ issue, lots, usedBatches, usedSuffixes }: LabelRunInput): { batch: number; suffix: number; shiftedFrom: number | null } => {
  const taken = new Set(usedBatches)
  const starts = Array.from({ length: Math.max(0, MAX_BATCH - lots + 1) }, (_, offset) => offset + 1)
  const free = starts.filter(start => Array.from({ length: lots }, (_, position) => start + position).every(batch => !taken.has(batch)))
  const wanted = issue > 1 ? Math.max(0, ...usedBatches) + 1 : 1
  const batch = free.find(start => start >= wanted) ?? free[0]
  if (batch === undefined) throw new Error(BATCHES_USED_UP)
  const suffixes = new Set(usedSuffixes)
  let suffix = issue
  while (suffixes.has(suffix)) suffix += 1
  return { batch, suffix, shiftedFrom: batch === wanted ? null : Math.min(wanted, MAX_BATCH) }
}
