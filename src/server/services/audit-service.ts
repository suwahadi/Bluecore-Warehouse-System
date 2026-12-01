import { aliasedTable, and, desc, eq, gte, lt, lte, type SQL } from 'drizzle-orm'
import { toCsv } from '@/domain/csv'
import { AppError } from '@/domain/errors'
import { db } from '../db/client'
import { auditEvents, users } from '../db/schema'

export const AUDIT_EXPORT_LIMIT = 10_000

type AuditFilter = {
  action?: string
  outcome?: 'success' | 'denied' | 'failed'
  actorUserId?: string
  targetType?: string
  targetId?: string
  from?: string
  to?: string
}

const actor = aliasedTable(users, 'actor')

const filterConditions = (filter: AuditFilter): SQL[] => {
  const conditions: SQL[] = []
  if (filter.action) conditions.push(eq(auditEvents.action, filter.action))
  if (filter.outcome) conditions.push(eq(auditEvents.outcome, filter.outcome))
  if (filter.actorUserId) conditions.push(eq(auditEvents.actorUserId, filter.actorUserId))
  if (filter.targetType) conditions.push(eq(auditEvents.targetType, filter.targetType))
  if (filter.targetId) conditions.push(eq(auditEvents.targetId, filter.targetId))
  if (filter.from) conditions.push(gte(auditEvents.occurredAt, new Date(filter.from)))
  if (filter.to) conditions.push(lte(auditEvents.occurredAt, new Date(filter.to)))
  return conditions
}

const selectEvents = () =>
  db()
    .select({
      id: auditEvents.id,
      occurredAt: auditEvents.occurredAt,
      action: auditEvents.action,
      outcome: auditEvents.outcome,
      actorUserId: auditEvents.actorUserId,
      actorName: actor.name,
      targetType: auditEvents.targetType,
      targetId: auditEvents.targetId,
      reason: auditEvents.reason,
      before: auditEvents.before,
      after: auditEvents.after,
      ip: auditEvents.ip,
      userAgent: auditEvents.userAgent,
      requestId: auditEvents.requestId,
    })
    .from(auditEvents)
    .leftJoin(actor, eq(actor.id, auditEvents.actorUserId))

export const listAuditEvents = async (query: AuditFilter & { cursor?: string; limit: number }) => {
  const conditions = filterConditions(query)
  if (query.cursor) {
    if (!/^\d{1,18}$/.test(query.cursor)) throw new AppError('VALIDATION_FAILED', { fields: { cursor: 'Cursor tidak valid.' } })
    conditions.push(lt(auditEvents.id, Number(query.cursor)))
  }
  const rows = await selectEvents()
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(auditEvents.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit).map(row => ({ ...row, occurredAt: row.occurredAt.toISOString() }))
  return { items: page, nextCursor: rows.length > query.limit ? String(page.at(-1)?.id) : null }
}

export const exportAuditCsv = async (filter: AuditFilter): Promise<string> => {
  const conditions = filterConditions(filter)
  const rows = await selectEvents()
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(auditEvents.id))
    .limit(AUDIT_EXPORT_LIMIT)
  return toCsv([
    ['Waktu (UTC)', 'Aksi', 'Hasil', 'Pelaku', 'ID pelaku', 'Jenis target', 'ID target', 'Alasan', 'IP', 'Request ID'],
    ...rows.map(row => [
      row.occurredAt.toISOString(),
      row.action,
      row.outcome,
      row.actorName ?? '',
      row.actorUserId ?? '',
      row.targetType ?? '',
      row.targetId ?? '',
      row.reason ?? '',
      row.ip ?? '',
      row.requestId ?? '',
    ]),
  ])
}
