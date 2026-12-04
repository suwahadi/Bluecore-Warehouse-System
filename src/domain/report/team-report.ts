export type ReportPeriod = 'today' | 'week' | 'month' | 'all'

export const REPORT_PERIODS: ReadonlyArray<{ key: ReportPeriod; label: string; days: number | null }> = [
  { key: 'today', label: 'Hari ini', days: 0 },
  { key: 'week', label: '7 hari', days: 6 },
  { key: 'month', label: '30 hari', days: 29 },
  { key: 'all', label: 'Semua', days: null },
]

export const periodOf = (value: unknown): ReportPeriod => REPORT_PERIODS.find(item => item.key === value)?.key ?? 'today'

const DAY_MS = 24 * 60 * 60 * 1000

export const periodStart = (period: ReportPeriod, today: string): string | null => {
  const days = REPORT_PERIODS.find(item => item.key === period)?.days ?? null
  if (days === null) return null
  return new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10)
}

export type WeightCheckValue = 'sesuai' | 'menyimpang' | 'manual'

export type ReportCarton = {
  packerId: string
  packer: string
  station: string | null
  day: string
  pcs: number
  weightGrams: number
  durationMs: number | null
  weightCheck: WeightCheckValue | null
  wrongScans: number | null
  typedInputs: number | null
}

export type PackerRow = {
  id: string
  packer: string
  stations: string[]
  cartons: number
  pcs: number
  kg: number
  seconds: number | null
  wrong: number | null
  typed: number | null
  weightWarnings: number
  manualWeights: number
}

export type DayRow = { day: string; cartons: number; pcs: number }

export type TeamReport = {
  packers: PackerRow[]
  days: DayRow[]
  totals: { cartons: number; pcs: number; seconds: number | null; wrong: number | null }
}

const meanSeconds = (durations: readonly number[]): number | null => (durations.length ? Math.round(durations.reduce((total, ms) => total + ms, 0) / durations.length / 1000) : null)

const recordedSum = (values: readonly (number | null)[]): number | null => {
  const recorded = values.filter((value): value is number => value !== null)
  return recorded.length ? recorded.reduce((total, value) => total + value, 0) : null
}

const durationsOf = (rows: readonly ReportCarton[]): number[] => rows.flatMap(row => (row.durationMs === null ? [] : [row.durationMs]))

const packerRow = (rows: readonly ReportCarton[]): PackerRow => {
  const first = rows[0]!
  return {
    id: first.packerId,
    packer: first.packer,
    stations: [...new Set(rows.flatMap(row => (row.station ? [row.station] : [])))].sort(),
    cartons: rows.length,
    pcs: rows.reduce((total, row) => total + row.pcs, 0),
    kg: Math.round(rows.reduce((total, row) => total + row.weightGrams, 0)) / 1000,
    seconds: meanSeconds(durationsOf(rows)),
    wrong: recordedSum(rows.map(row => row.wrongScans)),
    typed: recordedSum(rows.map(row => row.typedInputs)),
    weightWarnings: rows.filter(row => row.weightCheck === 'menyimpang').length,
    manualWeights: rows.filter(row => row.weightCheck === 'manual').length,
  }
}

const groupBy = <K>(rows: readonly ReportCarton[], keyOf: (row: ReportCarton) => K): ReportCarton[][] => {
  const groups = new Map<K, ReportCarton[]>()
  for (const row of rows) {
    const key = keyOf(row)
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return [...groups.values()]
}

const byName = (left: PackerRow, right: PackerRow): number => left.packer.localeCompare(right.packer, 'id') || left.id.localeCompare(right.id)

export const teamReport = (rows: readonly ReportCarton[]): TeamReport => ({
  packers: groupBy(rows, row => row.packerId).map(packerRow).sort(byName),
  days: groupBy(rows, row => row.day)
    .map(group => ({ day: group[0]!.day, cartons: group.length, pcs: group.reduce((total, row) => total + row.pcs, 0) }))
    .sort((left, right) => right.day.localeCompare(left.day)),
  totals: {
    cartons: rows.length,
    pcs: rows.reduce((total, row) => total + row.pcs, 0),
    seconds: meanSeconds(durationsOf(rows)),
    wrong: recordedSum(rows.map(row => row.wrongScans)),
  },
})

export const durationLabel = (seconds: number | null): string => {
  if (seconds === null) return '—'
  return seconds < 60 ? `${seconds} dtk` : `${Math.floor(seconds / 60)} mnt ${seconds % 60} dtk`
}

export const stationsLabel = (stations: readonly string[]): string => (stations.length ? stations.join(', ').replace(/ST-/g, 'Stasiun ') : '—')

export const kgLabel = (kg: number): string => (Math.round(kg * 100) / 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })
