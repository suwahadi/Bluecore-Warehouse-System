import { and, asc, eq } from 'drizzle-orm'
import { poNumberKey } from '@/domain/po/number'
import { db } from '@/server/db/client'
import { cartons, poClosures, productionJobs, purchaseOrders, reprintRequests } from '@/server/db/schema'
import { newId } from '@/server/security'

export const closeJobRaw = async (jobId: string): Promise<void> => {
  await db().update(productionJobs).set({ active: null }).where(eq(productionJobs.id, jobId))
}

export const jobIdOf = async (number: string): Promise<string> => {
  const [job] = await db().select({ id: productionJobs.id }).from(productionJobs).where(eq(productionJobs.number, number))
  if (!job) throw new Error(`Pekerjaan ${number} tidak ada.`)
  return job.id
}

export const clonePo = async (poId: string, number: string, issued?: string): Promise<{ id: string; jobId: string }> => {
  const [order] = await db().select().from(purchaseOrders).where(eq(purchaseOrders.id, poId))
  if (!order) throw new Error('PO contoh tidak ada.')
  const [job] = await db().select().from(productionJobs).where(and(eq(productionJobs.producerId, order.producerId), eq(productionJobs.number, order.number)))
  if (!job) throw new Error('PO contoh belum disiapkan.')
  const id = newId()
  const jobId = newId()
  await db().insert(purchaseOrders).values({ ...order, id, number, issued: issued ?? order.issued })
  await db()
    .insert(productionJobs)
    .values({ ...job, id: jobId, number, snapshot: { ...job.snapshot, number, issued: issued ?? job.snapshot.issued }, labelYear: null, labelBatch: null, labelSuffix: null })
  return { id, jobId }
}

export const jobActivity = async (jobId: string): Promise<boolean | null | undefined> => (await db().select({ active: productionJobs.active }).from(productionJobs).where(eq(productionJobs.id, jobId)))[0]?.active

export const cartonStatuses = async (jobId: string): Promise<Record<number, string>> =>
  Object.fromEntries((await db().select({ index: cartons.index, status: cartons.status }).from(cartons).where(eq(cartons.jobId, jobId)).orderBy(asc(cartons.index))).map(row => [row.index, row.status]))

export const requestStatuses = async (jobId: string): Promise<string[]> =>
  (await db().select({ kind: reprintRequests.kind, status: reprintRequests.status }).from(reprintRequests).where(eq(reprintRequests.jobId, jobId)).orderBy(asc(reprintRequests.kind))).map(row => `${row.kind} ${row.status}`)

export const closuresOf = async (number: string) =>
  db().select().from(poClosures).where(eq(poClosures.numberKey, poNumberKey(number))).orderBy(asc(poClosures.closedAt), asc(poClosures.issue))

export const recordReject = async (poId: string, userId: string, closedAt = new Date()): Promise<void> => {
  const [order] = await db().select().from(purchaseOrders).where(eq(purchaseOrders.id, poId))
  if (!order) throw new Error('PO contoh tidak ada.')
  const { producerId, no, number, planned, issued, deadline, product, variant, sku, qty, origin, ean13 } = order
  await db()
    .insert(poClosures)
    .values({
      id: newId(),
      producerId,
      number,
      numberKey: poNumberKey(number),
      issue: order.issue,
      kind: 'reject',
      order: { producerId, no, number, planned, issued, deadline, product, variant, sku, qty, origin, ean13, fileBox: { perBox: order.filePerBox, box: order.fileBox } },
      productCode: order.productCode,
      perBox: order.perBox,
      box: order.box,
      total: 0,
      jobId: null,
      reason: 'barang ditarik',
      closedBy: userId,
      closedAt,
    })
}
