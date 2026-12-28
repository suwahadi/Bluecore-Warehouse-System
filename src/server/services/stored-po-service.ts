import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { cartonTotals } from '@/domain/po/cartons'
import type { Lot } from '@/domain/po/lots'
import { db } from '../db/client'
import { poClosures, producers, purchaseOrders, shipmentCartons, shipments, users } from '../db/schema'
import type { AuthContext } from '../sessions'
import { cartonRowsFor, loadJobRecords, type CartonRow, type PoJob } from './job-records'
import { loadPoState, visibleTo, type PoState } from './po-service'

export type StoredPo = {
  id: string
  kind: 'selesai' | 'reject'
  poId: string | null
  number: string
  issue: number
  producer: { id: string; name: string }
  product: string
  variant: string
  qty: number
  total: number
  issued: string
  deadline: string
  closedAt: string
  shipments: string[]
}

export type StoredPoDetail = StoredPo & {
  perBox: number | null
  box: string | null
  ean13: string | null
  lots: Lot[]
  cartons: CartonRow[]
  rejected: { reason: string; by: string; at: string } | null
}

type JobShipment = { jobId: string; number: string; deliveredAt: Date | null }

type RejectedIssue = { closure: typeof poClosures.$inferSelect; producer: string; by: string }

const notStored = (): AppError => new AppError('NOT_FOUND', { message: 'PO ini tidak ada di PO Tersimpan.' })

const requireReader = (ctx: AuthContext): void => {
  if (ctx.role !== 'superadmin' && !(ctx.role === 'admin' && ctx.producer)) throw new AppError('FORBIDDEN')
}

const shipmentsByJob = async (jobIds: string[]): Promise<Map<string, JobShipment[]>> => {
  if (jobIds.length === 0) return new Map()
  const rows = await db()
    .selectDistinct({ jobId: shipmentCartons.jobId, number: shipments.number, deliveredAt: shipments.deliveredAt, printedAt: shipments.printedAt })
    .from(shipmentCartons)
    .innerJoin(shipments, eq(shipments.id, shipmentCartons.shipmentId))
    .where(and(inArray(shipmentCartons.jobId, jobIds), ne(shipmentCartons.state, 'tidak_ikut'), ne(shipments.status, 'batal')))
    .orderBy(asc(shipments.printedAt), asc(shipments.number))
  return Map.groupBy(rows, row => row.jobId)
}

const rejectedIssues = async (ctx: AuthContext, id?: string): Promise<RejectedIssue[]> =>
  db()
    .select({ closure: poClosures, producer: producers.name, by: users.name })
    .from(poClosures)
    .innerJoin(producers, eq(producers.id, poClosures.producerId))
    .innerJoin(users, eq(users.id, poClosures.closedBy))
    .where(and(eq(poClosures.kind, 'reject'), id === undefined ? undefined : eq(poClosures.id, id), ctx.role === 'superadmin' ? undefined : eq(poClosures.producerId, ctx.producer?.id ?? '')))

const deliveredAtOf = (job: PoJob, delivered: JobShipment[]): string => {
  const packedAt = job.cartons.map(carton => Date.parse(carton.packing?.at ?? '')).filter(Number.isFinite)
  return new Date(Math.max(0, ...packedAt, ...delivered.map(shipment => shipment.deliveredAt?.getTime() ?? 0))).toISOString()
}

const finishedPo = ({ row, producer }: PoState, job: PoJob, delivered: JobShipment[]): StoredPo => ({
  id: row.id,
  kind: 'selesai',
  poId: row.id,
  number: row.number,
  issue: row.issue,
  producer: { id: producer.id, name: producer.name },
  product: job.snapshot.product,
  variant: job.snapshot.variant,
  qty: job.snapshot.qty,
  total: cartonTotals(job.snapshot.qty, job.snapshot.perBox ?? 1).total,
  issued: row.issued,
  deadline: row.deadline,
  closedAt: deliveredAtOf(job, delivered),
  shipments: delivered.map(shipment => shipment.number),
})

const rejectedPo = ({ closure, producer }: RejectedIssue, carried: JobShipment[]): StoredPo => ({
  id: closure.id,
  kind: 'reject',
  poId: null,
  number: closure.number,
  issue: closure.issue,
  producer: { id: closure.producerId, name: producer },
  product: closure.order.product,
  variant: closure.order.variant,
  qty: closure.order.qty,
  total: closure.total,
  issued: closure.order.issued,
  deadline: closure.order.deadline,
  closedAt: closure.closedAt.toISOString(),
  shipments: carried.map(shipment => shipment.number),
})

const archivedStates = async (ctx: AuthContext, now: Date, scope?: { producerId: string; number: string }): Promise<Array<{ state: PoState; job: PoJob }>> => {
  const own = ctx.role === 'superadmin' || !ctx.producer ? undefined : { producerId: ctx.producer.id }
  const states = await loadPoState(db(), now, scope ?? own)
  return states.flatMap(state => (state.archived && state.job && visibleTo(ctx, state) ? [{ state, job: state.job }] : []))
}

export const storedPurchaseOrders = async (ctx: AuthContext, now = new Date()): Promise<StoredPo[]> => {
  requireReader(ctx)
  const [finished, rejected] = await Promise.all([archivedStates(ctx, now), rejectedIssues(ctx)])
  const byJob = await shipmentsByJob([...finished.map(({ job }) => job.id), ...rejected.flatMap(({ closure }) => closure.jobId ?? [])])
  const rows = [...finished.map(({ state, job }) => finishedPo(state, job, byJob.get(job.id) ?? [])), ...rejected.map(item => rejectedPo(item, byJob.get(item.closure.jobId ?? '') ?? []))]
  return rows.sort((a, b) => b.closedAt.localeCompare(a.closedAt) || b.number.localeCompare(a.number) || b.issue - a.issue)
}

const rejectedDetail = async (item: RejectedIssue): Promise<StoredPoDetail> => {
  const { closure } = item
  const job = closure.jobId ? (await loadJobRecords(db(), [closure.jobId])).get(closure.jobId) : undefined
  const carried = job ? ((await shipmentsByJob([job.id])).get(job.id) ?? []) : []
  return {
    ...rejectedPo(item, carried),
    perBox: closure.perBox,
    box: closure.box,
    ean13: closure.order.ean13 ?? null,
    lots: job?.lots ?? [],
    cartons: job ? cartonRowsFor(job, job.snapshot) : [],
    rejected: { reason: closure.reason ?? '', by: item.by, at: closure.closedAt.toISOString() },
  }
}

const finishedDetail = async (ctx: AuthContext, id: string, now: Date): Promise<StoredPoDetail> => {
  const [po] = await db().select({ producerId: purchaseOrders.producerId, number: purchaseOrders.number }).from(purchaseOrders).where(eq(purchaseOrders.id, id))
  const found = po && (await archivedStates(ctx, now, po)).find(({ state }) => state.row.id === id)
  if (!found) throw notStored()
  const { state, job } = found
  return {
    ...finishedPo(state, job, (await shipmentsByJob([job.id])).get(job.id) ?? []),
    perBox: job.snapshot.perBox,
    box: job.snapshot.box,
    ean13: job.snapshot.ean13,
    lots: job.lots,
    cartons: cartonRowsFor(job, job.snapshot),
    rejected: null,
  }
}

export const storedPurchaseOrder = async (ctx: AuthContext, id: string, now = new Date()): Promise<StoredPoDetail> => {
  requireReader(ctx)
  const [rejected] = await rejectedIssues(ctx, id)
  return rejected ? rejectedDetail(rejected) : finishedDetail(ctx, id, now)
}
