import { numberKeyOf } from '../po/number'
import type { StoredOrder } from './types'
import { orderKey } from './versions'

export type OrderClosure = { rejects: number; deleted: { number: string; order: StoredOrder } | null }

export type OrderClosures = ReadonlyMap<string, OrderClosure>

export const wasRejected = (closures: OrderClosures, order: { producerId: string; number: string }): boolean => (closures.get(numberKeyOf(order))?.rejects ?? 0) > 0

export const orderFinder = (orders: StoredOrder[]): ((order: { producerId: string; number: string }) => StoredOrder | undefined) => {
  const exact = new Map(orders.map(order => [orderKey(order), order]))
  const byNumber = new Map(orders.map(order => [numberKeyOf(order), order]))
  return order => exact.get(orderKey(order)) ?? byNumber.get(numberKeyOf(order))
}

export const guardRestored = (next: StoredOrder[], current: StoredOrder[], closures: OrderClosures, includeDeleted: boolean): { orders: StoredOrder[]; protectedNumbers: string[]; deletedNumbers: string[] } => {
  const active = orderFinder(current)
  const restored = orderFinder(next)
  const protectedOrders = current.filter(order => wasRejected(closures, order))
  const deletedNumbers: string[] = []
  const kept = next.flatMap(order => {
    const now = active(order)
    if (now) return [wasRejected(closures, now) ? now : order]
    const closure = closures.get(numberKeyOf(order))
    if (!closure?.deleted) return [order]
    deletedNumbers.push(closure.deleted.number)
    if (!includeDeleted) return []
    return [closure.rejects > 0 ? closure.deleted.order : { ...order, number: closure.deleted.number }]
  })
  return { orders: [...kept, ...protectedOrders.filter(order => !restored(order))], protectedNumbers: protectedOrders.map(order => order.number), deletedNumbers }
}
