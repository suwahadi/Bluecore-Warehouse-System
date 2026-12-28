import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import { numberKeyOf, poNumberKey } from '@/domain/po/number'
import type { StoredOrder } from '@/domain/sources/types'
import type { Executor } from '../db/client'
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
  await tx.update(productionJobs).set({ active: null, updatedAt: input.now, updatedBy: input.ctx.userId }).where(eq(productionJobs.id, job.id))
  if (input.kind === 'reject')
    await tx
      .update(cartons)
      .set({ status: 'ditarik' })
      .where(and(eq(cartons.jobId, job.id), ne(cartons.status, 'terkirim')))
  await cancelOpenRequests(tx, job.id)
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
