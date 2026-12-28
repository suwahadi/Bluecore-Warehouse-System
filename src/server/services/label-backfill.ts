import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm'
import { parseCartonBarcode14 } from '@/domain/po/barcode'
import type { Executor } from '../db/client'
import { cartonPrints, cartons, productionJobs, reprintRequests } from '../db/schema'

const backfillCartons = async (executor: Executor): Promise<number> => {
  const prints = await executor
    .select({ cartonId: cartons.id, barcode: cartonPrints.barcode })
    .from(cartonPrints)
    .innerJoin(cartons, eq(cartons.id, cartonPrints.cartonId))
    .where(and(isNull(cartons.barcode), isNotNull(cartonPrints.barcode)))
    .orderBy(asc(cartonPrints.printedAt), asc(cartonPrints.id))
  const lastByCarton = new Map(prints.map(print => [print.cartonId, print.barcode]))
  for (const [cartonId, barcode] of lastByCarton) await executor.update(cartons).set({ barcode }).where(eq(cartons.id, cartonId))
  return lastByCarton.size
}

const backfillJobs = async (executor: Executor): Promise<number> => {
  const printed = await executor
    .select({ jobId: cartons.jobId, barcode: cartons.barcode })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(and(isNull(productionJobs.labelYear), isNotNull(cartons.barcode)))
  let filled = 0
  for (const [jobId, rows] of Map.groupBy(printed, row => row.jobId)) {
    const labels = rows.flatMap(row => parseCartonBarcode14(row.barcode ?? '') ?? [])
    const [first] = labels.sort((a, b) => a.batch - b.batch)
    if (!first) continue
    await executor
      .update(productionJobs)
      .set({ labelYear: 2000 + Number(first.yy), labelBatch: first.batch, labelSuffix: 1 })
      .where(eq(productionJobs.id, jobId))
    filled += 1
  }
  return filled
}

const backfillRequests = async (executor: Executor): Promise<number> => {
  const rows = await executor
    .select({ id: reprintRequests.id, kind: reprintRequests.kind, status: reprintRequests.status, index: reprintRequests.cartonIndex })
    .from(reprintRequests)
    .where(isNull(reprintRequests.cartonIndexes))
  for (const row of rows) {
    const cartonIndexes = row.kind === 'label' && row.index !== null ? [row.index] : []
    await executor
      .update(reprintRequests)
      .set({ cartonIndexes, usedIndexes: row.status === 'dipakai' ? cartonIndexes : [], pendingIndexes: [] })
      .where(eq(reprintRequests.id, row.id))
  }
  return rows.length
}

export const backfillLabels = async (executor: Executor): Promise<{ cartons: number; jobs: number; requests: number }> => ({
  cartons: await backfillCartons(executor),
  jobs: await backfillJobs(executor),
  requests: await backfillRequests(executor),
})
