import { and, asc, count, desc, eq, exists, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import type { CartonFilter, CartonFilterStatus } from '@/domain/po/carton-filter'
import { cartonTotals, pcsInCarton } from '@/domain/po/cartons'
import type { IssueNote } from '@/domain/po/number'
import { cartonStatusLabel, type CartonStatusLabel } from '@/domain/po/status'
import { db } from '../db/client'
import { cartons, poClosures, producers, productionJobs, recordings, shipments, users } from '../db/schema'
import type { AuthContext } from '../sessions'
import { cartonSearch, productEan } from './carton-search'
import { visibleJob } from './closure-service'
import { cartonPackingOf, type CartonPacking } from './job-records'

export type { CartonFilter }

export const CARTON_LIST_LIMIT = 500

export type CartonListRow = IssueNote & {
  id: string
  producer: string
  number: string
  index: number
  total: number
  code: string
  barcode: string | null
  product: string
  variant: string
  qty: number
  bn: string | null
  packing: CartonPacking | null
  status: CartonStatusLabel
  shipment: string | null
  recorded: boolean
}

export type CartonListPage = { rows: CartonListRow[]; total: number; numbers: string[]; producers: Array<{ id: string; name: string }> }

const STATUS_CONDITION: Record<CartonFilterStatus, SQL | undefined> = {
  siap: eq(cartons.status, 'siap'),
  packing: eq(cartons.status, 'packing'),
  selesai: and(eq(cartons.status, 'selesai'), isNull(cartons.shipmentId)),
  'siap-jalan': and(eq(cartons.status, 'selesai'), isNotNull(cartons.shipmentId)),
  terkirim: eq(cartons.status, 'terkirim'),
  ditarik: eq(cartons.status, 'ditarik'),
}

const producerScope = (ctx: AuthContext, produsen?: string): SQL | undefined => {
  if (ctx.role === 'superadmin') return produsen ? eq(productionJobs.producerId, produsen) : undefined
  if (ctx.role === 'admin' && ctx.producer) return eq(productionJobs.producerId, ctx.producer.id)
  throw new AppError('FORBIDDEN')
}

const filterOf = (filter: CartonFilter): SQL | undefined =>
  and(
    filter.cari ? or(cartonSearch(filter.cari), productEan(filter.cari)) : undefined,
    filter.po ? eq(productionJobs.number, filter.po) : undefined,
    filter.status ? STATUS_CONDITION[filter.status] : undefined,
    filter.berat ? eq(cartons.weightCheck, filter.berat) : undefined,
  )

const cartonRows = (where: SQL | undefined) =>
  db()
    .select({
      carton: cartons,
      number: productionJobs.number,
      issue: productionJobs.issue,
      snapshot: productionJobs.snapshot,
      lots: productionJobs.lots,
      producer: producers.name,
      shipment: shipments.number,
      rejectReason: poClosures.reason,
      rejectedAt: poClosures.closedAt,
      recorded: sql<number>`${exists(db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, cartons.id)))}`,
    })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .innerJoin(producers, eq(producers.id, productionJobs.producerId))
    .leftJoin(shipments, eq(shipments.id, cartons.shipmentId))
    .leftJoin(poClosures, and(eq(poClosures.jobId, cartons.jobId), eq(poClosures.kind, 'reject')))
    .where(where)
    .orderBy(desc(cartons.createdAt), asc(productionJobs.number), desc(productionJobs.issue), asc(cartons.index))
    .limit(CARTON_LIST_LIMIT)

type ListedCarton = Awaited<ReturnType<typeof cartonRows>>[number]

const rowOf = ({ carton, snapshot, lots, ...row }: ListedCarton, nameOf: (id: string | null) => string): CartonListRow => ({
  id: carton.id,
  producer: row.producer,
  number: row.number,
  issue: row.issue,
  rejected: row.rejectedAt ? { reason: row.rejectReason ?? '', at: row.rejectedAt.toISOString() } : null,
  index: carton.index,
  total: snapshot.perBox ? cartonTotals(snapshot.qty, snapshot.perBox).total : 0,
  code: carton.code,
  barcode: carton.barcode,
  product: snapshot.product,
  variant: snapshot.variant,
  qty: snapshot.perBox ? pcsInCarton(snapshot.qty, snapshot.perBox, carton.index) : 0,
  bn: lots.find(lot => carton.index >= lot.from && carton.index <= lot.to)?.bn ?? null,
  packing: cartonPackingOf(carton, nameOf),
  status: cartonStatusLabel(carton.status, carton.shipmentId),
  shipment: row.shipment,
  recorded: Boolean(row.recorded),
})

export const listCartons = async (ctx: AuthContext, filter: CartonFilter): Promise<CartonListPage> => {
  const scope = and(producerScope(ctx, filter.produsen), visibleJob())
  const where = and(scope, filterOf(filter))
  const [rows, [tally], numberRows, userRows, producerRows] = await Promise.all([
    cartonRows(where),
    db().select({ total: count() }).from(cartons).innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId)).where(where),
    db().selectDistinct({ number: productionJobs.number }).from(cartons).innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId)).where(scope).orderBy(asc(productionJobs.number)),
    db().select({ id: users.id, name: users.name }).from(users),
    ctx.role === 'superadmin' ? db().select({ id: producers.id, name: producers.name }).from(producers).orderBy(asc(producers.name)) : Promise.resolve([]),
  ])
  const names = new Map(userRows.map(user => [user.id, user.name]))
  return { rows: rows.map(row => rowOf(row, id => (id ? (names.get(id) ?? '') : ''))), total: tally?.total ?? 0, numbers: numberRows.map(row => row.number), producers: producerRows }
}
