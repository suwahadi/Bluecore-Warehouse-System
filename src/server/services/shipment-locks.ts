import { and, asc, eq, inArray } from 'drizzle-orm'
import type { Transaction } from '../db/client'
import { cartons, dataSourceActive, productionJobs, purchaseOrders } from '../db/schema'

export type ShipmentScope = {
  orders: Array<typeof purchaseOrders.$inferSelect>
  jobs: Array<typeof productionJobs.$inferSelect>
  cartons: Array<typeof cartons.$inferSelect>
}

export const lockShipmentScope = async (tx: Transaction, producerId: string, poNumbers: readonly string[]): Promise<ShipmentScope> => {
  await tx.select({ source: dataSourceActive.source }).from(dataSourceActive).orderBy(dataSourceActive.source).for('share')
  const numbers = [...new Set(poNumbers)]
  if (numbers.length === 0) return { orders: [], jobs: [], cartons: [] }
  const orders = await tx
    .select()
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.producerId, producerId), inArray(purchaseOrders.number, numbers)))
    .orderBy(asc(purchaseOrders.id))
    .for('update')
  const jobs = await tx
    .select()
    .from(productionJobs)
    .where(and(eq(productionJobs.producerId, producerId), inArray(productionJobs.number, numbers)))
    .orderBy(asc(productionJobs.id))
    .for('update')
  const jobCartons =
    jobs.length > 0
      ? await tx
          .select()
          .from(cartons)
          .where(
            inArray(
              cartons.jobId,
              jobs.map(job => job.id),
            ),
          )
          .orderBy(asc(cartons.id))
          .for('update')
      : []
  return { orders, jobs, cartons: jobCartons }
}
