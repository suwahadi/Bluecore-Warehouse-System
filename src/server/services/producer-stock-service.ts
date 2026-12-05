import { asc } from 'drizzle-orm'
import { stockRowsOf, type StockCarton, type StockRow } from '@/domain/producer/stock'
import { db } from '../db/client'
import { cartons, producers, productionJobs, purchaseOrders } from '../db/schema'
import { requirePermission } from '../guards'
import type { AuthContext } from '../sessions'

export type ProducerStockPage = { rows: StockRow[]; producers: Array<{ id: string; name: string }> }

const orderKey = (producerId: string, number: string): string => `${producerId}:${number}`

export const producerStockPage = async (ctx: AuthContext): Promise<ProducerStockPage> => {
  requirePermission(ctx, 'producer.read')
  const [orders, jobs, cartonRows, producerRows] = await Promise.all([
    db()
      .select({ producerId: purchaseOrders.producerId, number: purchaseOrders.number, product: purchaseOrders.product, variant: purchaseOrders.variant, ean13: purchaseOrders.ean13, qty: purchaseOrders.qty, perBox: purchaseOrders.perBox })
      .from(purchaseOrders)
      .orderBy(asc(purchaseOrders.position)),
    db().select({ id: productionJobs.id, producerId: productionJobs.producerId, number: productionJobs.number }).from(productionJobs),
    db().select({ jobId: cartons.jobId, index: cartons.index, status: cartons.status, closedAt: cartons.closedAt }).from(cartons),
    db().select({ id: producers.id, name: producers.name }).from(producers),
  ])
  const cartonsByJob = Map.groupBy(cartonRows, carton => carton.jobId)
  const cartonsOf = new Map(
    jobs.map(job => [
      orderKey(job.producerId, job.number),
      (cartonsByJob.get(job.id) ?? []).map((carton): StockCarton => ({ index: carton.index, status: carton.status, closedAt: carton.closedAt?.toISOString() ?? null })),
    ]),
  )
  const nameOf = new Map(producerRows.map(producer => [producer.id, producer.name]))
  const rows = stockRowsOf(
    orders.flatMap(order => {
      const producer = nameOf.get(order.producerId)
      return producer === undefined ? [] : [{ ...order, producer, cartons: cartonsOf.get(orderKey(order.producerId, order.number)) ?? [] }]
    }),
  )
  const withOrders = new Set(rows.map(row => row.producerId))
  return {
    rows,
    producers: producerRows.filter(producer => withOrders.has(producer.id)).sort((a, b) => a.name.localeCompare(b.name, 'id')),
  }
}
