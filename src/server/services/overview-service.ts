import { and, count, eq, gte, lt, ne } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { packingNotes } from '@/domain/packing/notes'
import { dashboardOf, monitorStatsOf, type DashboardData, type MonitorStats, type OverviewPo } from '@/domain/po/overview'
import { db } from '../db/client'
import { productionJobs, shipmentCartons, shipments } from '../db/schema'
import type { AuthContext } from '../sessions'
import { jakartaToday, listItemFor, loadPoState, type PoState } from './po-service'

export type MonitorSnapshot = { producer: string; stats: MonitorStats; at: string }

const DAY_MS = 24 * 60 * 60 * 1000

export const producerOf = (ctx: AuthContext): { id: string; name: string } => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN')
  return ctx.producer
}

const dayOf = (iso: string): string => jakartaToday(new Date(iso))

const overviewPosOf = (ctx: AuthContext, states: PoState[]): OverviewPo[] =>
  states.map(state => {
    const job = state.job
    const firstBatch = job?.batchLabels[0]
    return {
      id: state.item.id,
      no: state.item.no,
      number: state.item.number,
      issue: state.item.issue,
      deadline: state.item.deadline,
      product: state.item.product,
      variant: state.item.variant,
      internal: state.internal,
      status: state.item.status,
      late: state.item.late,
      cartonsTotal: state.totals.total,
      cartons: (job?.cartons ?? []).map(carton => ({
        status: carton.status,
        onShipment: carton.shipmentId !== null,
        closedOn: carton.packing?.done && carton.packing.at ? dayOf(carton.packing.at) : null,
        printedOn: carton.prints.map(print => jakartaToday(print.printedAt)),
      })),
      batchLabel: firstBatch ? { on: dayOf(firstBatch.at), by: firstBatch.by } : null,
      reprintOk: listItemFor(ctx, state).reprintOk,
      notes: job ? packingNotes(job) : [],
    }
  })

const producerPos = async (ctx: AuthContext, producerId: string, now: Date): Promise<OverviewPo[]> => overviewPosOf(ctx, await loadPoState(db(), now, { producerId }))

const shippedToday = async (producerId: string, today: string): Promise<number> => {
  const start = new Date(`${today}T00:00:00+07:00`)
  const [row] = await db()
    .select({ total: count() })
    .from(shipmentCartons)
    .innerJoin(shipments, eq(shipments.id, shipmentCartons.shipmentId))
    .innerJoin(productionJobs, eq(productionJobs.id, shipmentCartons.jobId))
    .where(
      and(
        eq(shipments.producerId, producerId),
        eq(productionJobs.active, true),
        ne(shipments.status, 'batal'),
        ne(shipmentCartons.state, 'tidak_ikut'),
        gte(shipments.printedAt, start),
        lt(shipments.printedAt, new Date(start.getTime() + DAY_MS)),
      ),
    )
  return row?.total ?? 0
}

export const adminDashboard = async (ctx: AuthContext, now = new Date()): Promise<DashboardData> => {
  const producer = producerOf(ctx)
  return dashboardOf(await producerPos(ctx, producer.id, now), jakartaToday(now))
}

export const monitorSnapshot = async (ctx: AuthContext, now = new Date()): Promise<MonitorSnapshot> => {
  const producer = producerOf(ctx)
  const today = jakartaToday(now)
  const [pos, readyToday] = await Promise.all([producerPos(ctx, producer.id, now), shippedToday(producer.id, today)])
  return { producer: producer.name, stats: monitorStatsOf(pos, today, readyToday), at: now.toISOString() }
}
