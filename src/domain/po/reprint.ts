import type { Role } from '../roles'
import { rangesText } from '../shipping/sheet'

export type ReprintKind = 'label' | 'batch' | 'sj'

export type ReprintStatus = 'menunggu' | 'disetujui' | 'ditolak' | 'sebagian' | 'dipakai' | 'batal'

export const REPRINT_CHUNK = 50

const STATUS_TEXT: Record<Exclude<ReprintStatus, 'sebagian' | 'batal'>, string> = {
  menunggu: 'Menunggu Superadmin',
  disetujui: 'Disetujui, siap dicetak',
  ditolak: 'Ditolak',
  dipakai: 'Sudah dicetak ulang',
}

export const REPRINT_KIND_LABEL: Record<ReprintKind, string> = { label: 'Cetak ulang label kardus', batch: 'Cetak ulang label batch', sj: 'Cetak ulang surat jalan' }

export type ReprintView = {
  id: string
  kind: ReprintKind
  poId: string | null
  number: string
  producer: string
  label: string
  cartons: number[]
  used: number[]
  pending: number[]
  reason: string
  by: string
  at: string
  status: ReprintStatus
  decidedBy: string | null
  decidedAt: string | null
  note: string | null
  shipmentId: string | null
  version: number
}

export const reprintStatusText = (view: Pick<ReprintView, 'kind' | 'status' | 'cartons' | 'used'>): string => {
  if (view.status === 'sebagian') return `Sebagian dicetak (${view.used.length}/${view.cartons.length})`
  if (view.status === 'batal') return view.kind === 'sj' ? 'Batal, surat jalan dibatalkan' : 'Batal, PO di-reject atau dihapus'
  return STATUS_TEXT[view.status]
}

const RANGE_LIMIT = 40

const subjectOf = (view: ReprintView): string => {
  if (view.kind === 'sj') return view.label
  if (view.kind === 'batch') return `${view.number} · Label batch`
  const ranges = rangesText(view.cartons)
  return `${view.number} · ${ranges.length <= RANGE_LIMIT ? `Kardus ${ranges}` : `${view.cartons.length} kardus`}`
}

export const reprintSummary = (items: readonly ReprintView[], role: Role): { count: number; text: string } | null => {
  const superadmin = role === 'superadmin'
  const shown = superadmin ? items.filter(item => item.status === 'menunggu') : items
  const first = shown[0]
  if (!first) return null
  const parts = [subjectOf(first), ...(superadmin ? [] : [reprintStatusText(first)]), ...(shown.length > 1 ? [`dan ${shown.length - 1} lainnya`] : [])]
  return { count: shown.length, text: parts.join(' · ') }
}

export const openBatchRequest = <T extends Pick<ReprintView, 'kind' | 'status'>>(items: readonly T[]): T | undefined => items.find(item => item.kind === 'batch' && (item.status === 'menunggu' || item.status === 'disetujui'))

export type ReprintCarton = { index: number; printed: boolean; shipped: boolean }

export const reprintTargets = (cartons: readonly ReprintCarton[], from: number, to: number): { eligible: number[]; unprinted: number[]; shipped: number[] } => {
  const inRange = cartons.filter(carton => carton.index >= from && carton.index <= to)
  const indexesOf = (rows: readonly ReprintCarton[]): number[] => rows.map(carton => carton.index)
  return {
    eligible: indexesOf(inRange.filter(carton => carton.printed && !carton.shipped)),
    unprinted: indexesOf(inRange.filter(carton => !carton.printed)),
    shipped: indexesOf(inRange.filter(carton => carton.printed && carton.shipped)),
  }
}

export type ReprintPermit = { cartons: number[]; used: number[]; pending: number[] }

export const reprintLeft = (permit: ReprintPermit, shipped: ReadonlySet<number>): number[] => permit.cartons.filter(index => !permit.used.includes(index) && !permit.pending.includes(index) && !shipped.has(index))

const GROUPS: Record<'superadmin' | 'admin', ReprintStatus[]> = { superadmin: ['menunggu', 'disetujui', 'sebagian'], admin: ['disetujui', 'sebagian', 'menunggu'] }

export const sortReprints = <T extends ReprintView>(items: readonly T[], role: 'superadmin' | 'admin'): T[] => {
  const rank = (status: ReprintStatus): number => {
    const at = GROUPS[role].indexOf(status)
    return at < 0 ? GROUPS[role].length : at
  }
  return [...items].sort((a, b) => rank(a.status) - rank(b.status) || b.at.localeCompare(a.at))
}

export const pendingByProducer = (items: readonly ReprintView[]): Map<string, number> => {
  const counts = new Map<string, number>()
  for (const item of items) if (item.status === 'menunggu') counts.set(item.producer, (counts.get(item.producer) ?? 0) + 1)
  return counts
}

export const requestsFor = (items: readonly ReprintView[], producer: string): ReprintView[] => items.filter(item => producer === '' || item.producer === producer)
