import type { JobSnapshot } from '@/domain/po/status'
import { db } from '@/server/db/client'
import { cartonPrints, cartons, productionJobs } from '@/server/db/schema'
import { newId } from '@/server/security'

export const PROBIOMAX_SNAPSHOT: JobSnapshot = { number: 'PO.001/CNTG/FLEXO/2026', product: 'Probiomax', variant: '500 ml', ean13: '8992005050024', code: 'PX', qty: 375, issued: '2026-11-17', perBox: 15, box: 'Kardus L' }

export const markPrepared = async (producerId: string, number: string, snapshot: JobSnapshot, userId: string): Promise<string> => {
  const id = newId()
  const now = new Date()
  await db().insert(productionJobs).values({ id, producerId, number, snapshot, lots: [], createdAt: now, updatedAt: now, updatedBy: userId })
  return id
}

export const markPrinted = async (jobId: string, index: number, code: string, barcode: string | null, userId: string): Promise<void> => {
  const cartonId = newId()
  const now = new Date()
  await db().insert(cartons).values({ id: cartonId, jobId, index, code, createdAt: now })
  await db().insert(cartonPrints).values({ id: newId(), cartonId, runId: newId(), printedAt: now, printedBy: userId, reason: null, barcode })
}
