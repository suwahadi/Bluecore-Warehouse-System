import { and, asc, eq, exists, inArray, isNull, ne, or, type SQL } from 'drizzle-orm'
import { DELETED_PO, REJECTED_LABEL } from '@/domain/po/closure'
import { numberKeyOf, poNumberKey } from '@/domain/po/number'
import type { DerivedOrder } from '@/domain/sources/derive'
import type { StoredOrder } from '@/domain/sources/types'
import { lockChanges } from '@/domain/sources/versions'
import { db, type Executor } from '../db/client'
import { cartons, poClosures, productionJobs, reprintRequests } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import type { PoState } from './po-service'

export type ClosureKind = 'reject' | 'hapus'

export type ClosureSummary = { rejects: number; deleted: typeof poClosures.$inferSelect | null }

const cancelOpenRequests = async (tx: Executor, jobId: string): Promise<void> => {
  const open = await tx
    .select({ id: reprintRequests.id, version: reprintRequests.version })
    .from(reprintRequests)
    .where(and(eq(reprintRequests.jobId, jobId), ne(reprintRequests.kind, 'sj'), inArray(reprintRequests.status, ['menunggu', 'disetujui', 'sebagian'])))
    .orderBy(asc(reprintRequests.id))
    .for('update')
  for (const request of open)
    await tx
      .update(reprintRequests)
      .set({ status: 'batal', version: request.version + 1 })
      .where(eq(reprintRequests.id, request.id))
}

export const retireJob = async (tx: Executor, jobId: string, ctx: AuthContext, now: Date): Promise<void> => {
  await tx.update(productionJobs).set({ active: null, updatedAt: now, updatedBy: ctx.userId }).where(eq(productionJobs.id, jobId))
  await cancelOpenRequests(tx, jobId)
}

export const closeIssue = async (tx: Executor, input: { state: PoState; order: StoredOrder; kind: ClosureKind; reason: string | null; ctx: AuthContext; now: Date }): Promise<void> => {
  const { row, job, totals } = input.state
  await tx.insert(poClosures).values({
    id: newId(),
    producerId: row.producerId,
    number: row.number,
    numberKey: poNumberKey(row.number),
    issue: row.issue,
    kind: input.kind,
    order: input.order,
    productCode: row.productCode,
    perBox: row.perBox,
    box: row.box,
    total: totals.total,
    jobId: job?.id ?? null,
    reason: input.reason,
    closedBy: input.ctx.userId,
    closedAt: input.now,
  })
  if (!job) return
  await retireJob(tx, job.id, input.ctx, input.now)
  if (input.kind === 'reject')
    await tx
      .update(cartons)
      .set({ status: 'ditarik' })
      .where(and(eq(cartons.jobId, job.id), ne(cartons.status, 'terkirim')))
}

export const closuresByKey = async (executor: Executor): Promise<Map<string, ClosureSummary>> => {
  const rows = await executor.select().from(poClosures).orderBy(asc(poClosures.closedAt), asc(poClosures.issue))
  const byKey = Map.groupBy(rows, numberKeyOf)
  return new Map(
    [...byKey].map(([key, closures]) => [
      key,
      { rejects: closures.filter(closure => closure.kind === 'reject').length, deleted: closures.filter(closure => closure.kind === 'hapus' && closure.restoredAt === null).at(-1) ?? null },
    ]),
  )
}

export const deletedJobMatches = async (executor: Executor, deleted: typeof poClosures.$inferSelect, order: DerivedOrder): Promise<boolean | null> => {
  if (deleted.jobId === null) return null
  const [job] = await executor.select({ snapshot: productionJobs.snapshot }).from(productionJobs).where(eq(productionJobs.id, deleted.jobId))
  if (!job) return null
  const [printed] = await executor.select({ id: cartons.id }).from(cartons).where(eq(cartons.jobId, deleted.jobId)).limit(1)
  return lockChanges(order, { state: printed ? 'printed' : 'prepared', snapshot: job.snapshot }).length === 0
}

export const reviveDeleted = async (tx: Executor, orders: DerivedOrder[], now: Date): Promise<void> => {
  const closures = await closuresByKey(tx)
  for (const order of orders) {
    const deleted = closures.get(numberKeyOf(order))?.deleted
    if (!deleted) continue
    await tx
      .update(poClosures)
      .set({ restoredAt: now })
      .where(and(eq(poClosures.producerId, deleted.producerId), eq(poClosures.numberKey, deleted.numberKey), eq(poClosures.kind, 'hapus'), isNull(poClosures.restoredAt)))
    if (deleted.jobId === null || !(await deletedJobMatches(tx, deleted, order))) continue
    const [active] = await tx
      .select({ id: productionJobs.id })
      .from(productionJobs)
      .where(and(eq(productionJobs.producerId, deleted.producerId), eq(productionJobs.number, deleted.number), eq(productionJobs.active, true)))
    if (!active) await tx.update(productionJobs).set({ active: true, updatedAt: now }).where(eq(productionJobs.id, deleted.jobId))
  }
}

export const visibleJob = (): SQL | undefined =>
  or(
    eq(productionJobs.active, true),
    exists(
      db()
        .select({ id: poClosures.id })
        .from(poClosures)
        .where(and(eq(poClosures.jobId, productionJobs.id), eq(poClosures.kind, 'reject'))),
    ),
  )

export const closedJobMessage = async (executor: Executor, jobId: string): Promise<string | null> => {
  const closures = await executor.select({ kind: poClosures.kind }).from(poClosures).where(eq(poClosures.jobId, jobId))
  if (closures.length === 0) return null
  return closures.some(closure => closure.kind === 'reject') ? REJECTED_LABEL : DELETED_PO
}

export const rejectedLabelsOf = async (executor: Executor, order: { producerId: string; number: string }): Promise<string[]> => {
  const rows = await executor
    .select({ code: cartons.code, barcode: cartons.barcode })
    .from(poClosures)
    .innerJoin(cartons, eq(cartons.jobId, poClosures.jobId))
    .where(and(eq(poClosures.producerId, order.producerId), eq(poClosures.numberKey, poNumberKey(order.number)), eq(poClosures.kind, 'reject')))
  return rows.flatMap(row => (row.barcode ? [row.barcode, row.code] : [row.code]))
}
