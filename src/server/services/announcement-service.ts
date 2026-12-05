import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm'
import { ANNOUNCEMENT_LIST_LIMIT, announcementError, audienceOf, jakartaDay, type AnnouncementAudience, type AnnouncementView } from '@/domain/announcements'
import { AppError } from '@/domain/errors'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { announcementProducers, announcements, producers, users } from '../db/schema'
import { requirePermission } from '../guards'
import { newId } from '../security'
import type { AuthContext } from '../sessions'

type AnnouncementInput = { text: string; until: string; producerIds?: string[] }

type AnnouncementRow = { id: string; audience: AnnouncementAudience; text: string; until: string; at: Date; by: string }

const invalid = (message: string) => new AppError('VALIDATION_FAILED', { message })

const viewOf = (row: AnnouncementRow, targets: Array<{ id: string; name: string }> = []): AnnouncementView => ({
  id: row.id,
  audience: row.audience,
  text: row.text,
  until: row.until,
  at: row.at.toISOString(),
  by: row.by,
  producers: targets,
})

const columns = { id: announcements.id, audience: announcements.audience, text: announcements.text, until: announcements.until, at: announcements.createdAt, by: users.name }

const targetsOf = async (ids: string[]): Promise<Map<string, Array<{ id: string; name: string }>>> => {
  if (ids.length === 0) return new Map()
  const rows = await db()
    .select({ announcementId: announcementProducers.announcementId, id: producers.id, name: producers.name })
    .from(announcementProducers)
    .innerJoin(producers, eq(producers.id, announcementProducers.producerId))
    .where(inArray(announcementProducers.announcementId, ids))
    .orderBy(asc(producers.name))
  const grouped = Map.groupBy(rows, row => row.announcementId)
  return new Map([...grouped].map(([key, items]) => [key, items.map(item => ({ id: item.id, name: item.name }))]))
}

export const announcementFeed = async (ctx: AuthContext): Promise<AnnouncementView[]> => {
  if ((ctx.role !== 'admin' && ctx.role !== 'staff') || !ctx.producer) return []
  const rows = await db()
    .select(columns)
    .from(announcements)
    .innerJoin(announcementProducers, eq(announcementProducers.announcementId, announcements.id))
    .innerJoin(users, eq(users.id, announcements.createdBy))
    .where(and(eq(announcementProducers.producerId, ctx.producer.id), eq(announcements.audience, ctx.role), isNull(announcements.deletedAt)))
    .orderBy(desc(announcements.createdAt), desc(announcements.id))
    .limit(ANNOUNCEMENT_LIST_LIMIT)
  return rows.map(row => viewOf(row))
}

export const deletableAnnouncements = async (ctx: AuthContext): Promise<AnnouncementView[]> => {
  requirePermission(ctx, 'announcement.write')
  const audience = audienceOf(ctx.role)
  if (!audience) return []
  const scope = ctx.role === 'superadmin' ? isNull(announcements.deletedAt) : and(eq(announcements.createdBy, ctx.userId), eq(announcements.audience, audience), isNull(announcements.deletedAt))
  const rows = await db()
    .select(columns)
    .from(announcements)
    .innerJoin(users, eq(users.id, announcements.createdBy))
    .where(scope)
    .orderBy(desc(announcements.createdAt), desc(announcements.id))
    .limit(ANNOUNCEMENT_LIST_LIMIT)
  const targets = await targetsOf(rows.map(row => row.id))
  return rows.map(row => viewOf(row, targets.get(row.id)))
}

const targetIdsOf = async (ctx: AuthContext, input: AnnouncementInput): Promise<string[]> => {
  if (ctx.role === 'admin') {
    if (input.producerIds !== undefined) throw invalid('Admin menulis pengumuman untuk Staf produsennya sendiri.')
    return ctx.producer ? [ctx.producer.id] : []
  }
  const ids = [...new Set(input.producerIds ?? [])]
  if (ids.length === 0) return []
  const active = await db()
    .select({ id: producers.id })
    .from(producers)
    .where(and(inArray(producers.id, ids), eq(producers.status, 'active')))
  return active.length === ids.length ? ids : []
}

export const createAnnouncement = async (ctx: AuthContext, input: AnnouncementInput, meta: RequestMeta, now = new Date()): Promise<AnnouncementView> => {
  requirePermission(ctx, 'announcement.write')
  const audience = audienceOf(ctx.role)
  if (!audience) throw new AppError('FORBIDDEN')
  const producerIds = await targetIdsOf(ctx, input)
  const error = announcementError({ text: input.text, until: input.until, producerCount: producerIds.length }, jakartaDay(now))
  if (error) throw invalid(error)
  const id = newId()
  const text = input.text.trim()
  await db().transaction(async tx => {
    await tx.insert(announcements).values({ id, audience, text, until: input.until, createdBy: ctx.userId, createdAt: now })
    await tx.insert(announcementProducers).values(producerIds.map(producerId => ({ announcementId: id, producerId })))
    await recordAudit(
      tx,
      meta,
      { action: 'announcement.created', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'announcement', targetId: id, after: { audience, producerIds, text, until: input.until } },
      now,
    )
  })
  const targets = await targetsOf([id])
  return viewOf({ id, audience, text, until: input.until, at: now, by: ctx.name }, targets.get(id))
}

export const deleteAnnouncement = async (ctx: AuthContext, id: string, meta: RequestMeta, now = new Date()): Promise<void> => {
  requirePermission(ctx, 'announcement.write')
  await db().transaction(async tx => {
    const [row] = await tx
      .select({ text: announcements.text, createdBy: announcements.createdBy })
      .from(announcements)
      .where(and(eq(announcements.id, id), isNull(announcements.deletedAt), ctx.role === 'superadmin' ? undefined : eq(announcements.createdBy, ctx.userId)))
      .for('update')
    if (!row) throw new AppError('NOT_FOUND', { message: 'Pengumuman tidak ditemukan.' })
    await tx.update(announcements).set({ deletedAt: now, deletedBy: ctx.userId }).where(eq(announcements.id, id))
    await recordAudit(
      tx,
      meta,
      { action: 'announcement.deleted', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'announcement', targetId: id, before: { text: row.text, createdBy: row.createdBy } },
      now,
    )
  })
}
