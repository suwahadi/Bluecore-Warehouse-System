import type { CartonStatusKey } from '../packing/next-carton'
import type { InternalStatus, ShownStatus } from './status'

export type OverviewCarton = { status: CartonStatusKey; onShipment: boolean; closedOn: string | null; printedOn: string[] }

export type OverviewPo = {
  id: string
  no: number
  number: string
  issue: number
  deadline: string
  product: string
  variant: string
  internal: InternalStatus
  status: ShownStatus
  late: boolean
  cartonsTotal: number
  cartons: OverviewCarton[]
  batchLabel: { on: string; by: string } | null
  reprintOk: boolean
  notes: string[]
}

export type DeadlineRow = { id: string; number: string; issue: number; deadline: string; product: string; variant: string; status: ShownStatus; late: boolean; reprintOk: boolean }

export type ProducingRow = { id: string; number: string; issue: number; product: string; variant: string; batchOn: string; batchBy: string; reprintOk: boolean }

export type NoteRow = { id: string; number: string; issue: number; text: string }

export type DashboardData = {
  total: number
  lateCount: number
  dueToday: number
  printedToday: number
  printedEver: number
  producing: number
  fresh: number
  deadlineRows: DeadlineRow[]
  producingRows: ProducingRow[]
  notes: NoteRow[]
}

const DEADLINE_ROWS = 8
const PRODUCING_ROWS = 12
const NOTE_ROWS = 10

const unshipped = (po: OverviewPo): boolean => po.internal !== 'Selesai'

const byDeadline = (a: OverviewPo, b: OverviewPo): number => a.deadline.localeCompare(b.deadline) || a.no - b.no

const deadlineRowOf = (po: OverviewPo): DeadlineRow => ({ id: po.id, number: po.number, issue: po.issue, deadline: po.deadline, product: po.product, variant: po.variant, status: po.status, late: po.late, reprintOk: po.reprintOk })

export const dashboardOf = (pos: OverviewPo[], today: string): DashboardData => {
  const open = pos.filter(unshipped)
  const approved = pos.filter(po => po.reprintOk).sort(byDeadline)
  const nearest = open.filter(po => po.deadline && !po.reprintOk).sort(byDeadline)
  const producing = pos.filter(po => po.internal === 'Berjalan')
  return {
    total: pos.length,
    lateCount: open.filter(po => po.deadline && po.deadline < today).length,
    dueToday: open.filter(po => po.deadline === today).length,
    printedToday: pos.filter(po => po.cartons.some(carton => carton.printedOn.includes(today))).length,
    printedEver: pos.filter(po => po.cartons.some(carton => carton.printedOn.length > 0)).length,
    producing: producing.length,
    fresh: pos.filter(po => po.status === 'Baru').length,
    deadlineRows: [...approved, ...nearest].slice(0, Math.max(DEADLINE_ROWS, approved.length)).map(deadlineRowOf),
    producingRows: producing.slice(0, PRODUCING_ROWS).map(po => ({
      id: po.id,
      number: po.number,
      issue: po.issue,
      product: po.product,
      variant: po.variant,
      batchOn: po.batchLabel?.on ?? '',
      batchBy: po.batchLabel?.by ?? '',
      reprintOk: po.reprintOk,
    })),
    notes: pos
      .filter(po => po.notes.length > 0)
      .slice(0, NOTE_ROWS)
      .map(po => ({ id: po.id, number: po.number, issue: po.issue, text: po.notes.join('; ') })),
  }
}

const dayFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' })

export const deadlineLabel = (date: string): string => (date ? dayFormat.format(new Date(`${date}T00:00:00+07:00`)) : '—')

export type MonitorStats = {
  target: number
  targetDone: number
  targetBatch: number
  produksiPo: number
  packedToday: number
  ready: number
  packing: number
  siapJalan: number
  toShip: number
  backlog: number
  readyToday: number
}

export type MonitorRingKey = 'target' | 'produksi' | 'packing' | 'siapJalan' | 'backlog'

export type MonitorRing = { key: MonitorRingKey; title: string; label: string; value: number | null; total: number; percent: boolean }

export const monitorStatsOf = (pos: OverviewPo[], today: string, readyToday: number): MonitorStats => {
  const stats: MonitorStats = { target: 0, targetDone: 0, targetBatch: 0, produksiPo: 0, packedToday: 0, ready: 0, packing: 0, siapJalan: 0, toShip: 0, backlog: 0, readyToday }
  for (const po of pos) {
    const planned = po.cartonsTotal
    const count = (status: CartonStatusKey): number => po.cartons.filter(carton => carton.status === status).length
    const shipped = count('terkirim')
    const onWay = po.cartons.filter(carton => carton.status === 'selesai' && carton.onShipment).length
    const moving = shipped + onWay
    stats.ready += count('siap')
    stats.packing += count('packing')
    stats.siapJalan += onWay
    stats.toShip += count('selesai') - onWay
    stats.packedToday += po.cartons.filter(carton => carton.closedOn === today).length
    if (po.deadline && po.deadline <= today && shipped < planned) {
      stats.target += planned
      stats.targetDone += Math.min(planned, moving)
      if (po.batchLabel) stats.targetBatch += planned
    }
    if (po.batchLabel && po.cartons.length === 0) stats.produksiPo += 1
    stats.backlog += Math.max(0, planned - moving)
  }
  return stats
}

export const monitorRings = (stats: MonitorStats): MonitorRing[] => [
  { key: 'target', title: 'Target Hari Ini', label: 'Target hari ini', value: stats.target ? Math.floor((stats.targetDone / stats.target) * 100) : null, total: 100, percent: true },
  { key: 'produksi', title: 'Produksi', label: 'Kardus target yang label batch-nya sudah dicetak', value: stats.targetBatch, total: stats.target, percent: false },
  { key: 'packing', title: 'Packing', label: 'Kardus selesai packing hari ini', value: stats.packedToday, total: stats.ready + stats.packing, percent: false },
  { key: 'siapJalan', title: 'Siap jalan', label: 'Kardus Siap jalan dari Selesai packing', value: stats.siapJalan, total: stats.siapJalan + stats.toShip, percent: false },
  { key: 'backlog', title: 'Backlog', label: 'Backlog selesai hari ini', value: stats.backlog ? Math.round((stats.readyToday / stats.backlog) * 100) : 0, total: 100, percent: true },
]

const idNumber = (value: number): string => value.toLocaleString('id-ID')

export const ringArc = (ring: Pick<MonitorRing, 'value' | 'total'>): number => (ring.value === null || !ring.total ? 0 : Math.min(100, Math.max(0, (ring.value / ring.total) * 100)))

export const ringText = (ring: Pick<MonitorRing, 'value' | 'percent'>): string => (ring.value === null ? '—' : `${idNumber(ring.value)}${ring.percent ? '%' : ''}`)

export const ringAria = (ring: MonitorRing): string => (ring.value === null ? `${ring.label}: belum ada data` : `${ring.label}: ${ringText(ring)}${ring.percent ? '' : ` dari ${idNumber(ring.total)} kardus`}`)
