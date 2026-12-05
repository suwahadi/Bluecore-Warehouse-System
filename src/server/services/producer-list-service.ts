import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { HISTORY_ACTIONS, historyChange, type HistoryAction } from '@/domain/producer/directory'
import { db } from '../db/client'
import { auditEvents, manufacturers, producers, purchaseOrders, users } from '../db/schema'
import { requirePermission } from '../guards'
import type { AuthContext } from '../sessions'
import { listProducers, suggestedManufacturerNo, type ProducerView } from './producer-service'
import { shippingRecipient, type RecipientView } from './shipping-contact-service'

export type ProducerRow = ProducerView & { poCount: number; activeStaff: number; address: string | null; phone: string | null }

export type ProducerHistoryRow = { id: number; at: string; by: string | null; change: string; note: string | null }

export type ProducerListPage = {
  producers: ProducerRow[]
  suggestedManufacturerNo: number | null
  manufacturers: Array<{ m: number; name: string }>
  history: ProducerHistoryRow[]
  recipient: RecipientView
}

export const HISTORY_LIMIT = 50

const isHistoryAction = (value: string): value is HistoryAction => HISTORY_ACTIONS.some(action => action === value)

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

const countsBy = (rows: Array<{ producerId: string | null; total: number }>): Map<string | null, number> => new Map(rows.map(row => [row.producerId, row.total]))

export const producerRows = async (): Promise<ProducerRow[]> => {
  const [views, orders, staff, contacts] = await Promise.all([
    listProducers(),
    db()
      .select({ producerId: purchaseOrders.producerId, total: sql<number>`count(*)`.mapWith(Number) })
      .from(purchaseOrders)
      .groupBy(purchaseOrders.producerId),
    db()
      .select({ producerId: users.producerId, total: sql<number>`count(*)`.mapWith(Number) })
      .from(users)
      .where(and(eq(users.role, 'staff'), eq(users.status, 'active')))
      .groupBy(users.producerId),
    db().select({ id: producers.id, address: producers.sjAddress, phone: producers.sjPhone }).from(producers),
  ])
  const orderCount = countsBy(orders)
  const staffCount = countsBy(staff)
  const contactOf = new Map(contacts.map(contact => [contact.id, contact]))
  return views.map(view => ({
    ...view,
    poCount: orderCount.get(view.id) ?? 0,
    activeStaff: staffCount.get(view.id) ?? 0,
    address: contactOf.get(view.id)?.address ?? null,
    phone: contactOf.get(view.id)?.phone ?? null,
  }))
}

const producerHistory = async (): Promise<ProducerHistoryRow[]> => {
  const rows = await db()
    .select({
      id: auditEvents.id,
      at: auditEvents.occurredAt,
      action: auditEvents.action,
      targetType: auditEvents.targetType,
      targetId: auditEvents.targetId,
      reason: auditEvents.reason,
      after: auditEvents.after,
      by: users.name,
    })
    .from(auditEvents)
    .leftJoin(users, eq(users.id, auditEvents.actorUserId))
    .where(and(eq(auditEvents.outcome, 'success'), inArray(auditEvents.action, [...HISTORY_ACTIONS])))
    .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
    .limit(HISTORY_LIMIT)
  const targetIds = [...new Set(rows.flatMap(row => (row.targetType === 'producer' && row.targetId ? [row.targetId] : [])))]
  const named = targetIds.length ? await db().select({ id: producers.id, name: producers.name, code: producers.code }).from(producers).where(inArray(producers.id, targetIds)) : []
  const producerOf = new Map(named.map(item => [item.id, item]))
  return rows.flatMap(row => {
    if (!isHistoryAction(row.action)) return []
    const producer = row.targetType === 'producer' && row.targetId ? producerOf.get(row.targetId) : undefined
    const after = isRecord(row.after) ? row.after : {}
    const change = historyChange({
      action: row.action,
      producerName: producer?.name ?? null,
      producerCode: producer?.code ?? null,
      changedKeys: Object.keys(after),
      recipientName: row.action === 'shipping.recipient_updated' && typeof after.name === 'string' ? after.name : null,
    })
    return [{ id: row.id, at: row.at.toISOString(), by: row.by ?? null, change, note: row.reason ?? null }]
  })
}

export const producerListPage = async (ctx: AuthContext): Promise<ProducerListPage> => {
  requirePermission(ctx, 'producer.read')
  const [rows, suggested, list, history, recipient] = await Promise.all([
    producerRows(),
    suggestedManufacturerNo(),
    db().select({ m: manufacturers.m, name: manufacturers.name }).from(manufacturers).orderBy(asc(manufacturers.m)),
    producerHistory(),
    shippingRecipient(),
  ])
  return { producers: rows, suggestedManufacturerNo: suggested, manufacturers: list, history, recipient }
}
