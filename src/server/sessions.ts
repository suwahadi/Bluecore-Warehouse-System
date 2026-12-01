import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import { permissionsFor, type Permission } from '@/domain/permissions'
import { roleNeedsProducer, type Role } from '@/domain/roles'
import { extendIdle, openSessionWindow, sessionIsLive, touchIsDue, type SessionWindow } from '@/domain/session-policy'
import { config } from './config'
import { db, type Executor, type Transaction } from './db/client'
import { producers, sessions, stations, users } from './db/schema'
import type { RequestMeta } from './audit'
import { hashToken, newId, newSessionToken } from './security'

export const SESSION_COOKIE = 'bc_session'

export type ProducerRef = { id: string; code: string; name: string }

export type AuthContext = {
  sessionId: string
  userId: string
  name: string
  username: string
  role: Role
  producer: ProducerRef | null
  stationCode: string | null
  permissions: Permission[]
  mustChangePassword: boolean
  stepUpUntil: Date | null
  idleExpiresAt: Date
  absoluteExpiresAt: Date
}

export type OpenedSession = SessionWindow & { id: string; token: string }

export const openSession = async (
  tx: Transaction,
  input: { userId: string; role: Role; stationId: string | null; meta: RequestMeta; now: Date },
): Promise<OpenedSession> => {
  const token = newSessionToken()
  const window = openSessionWindow(input.now, config().sessionPolicy)
  const id = newId()
  await tx.insert(sessions).values({
    id,
    tokenHash: hashToken(token),
    userId: input.userId,
    role: input.role,
    stationId: input.stationId,
    createdAt: input.now,
    lastSeenAt: input.now,
    idleExpiresAt: window.idleExpiresAt,
    absoluteExpiresAt: window.absoluteExpiresAt,
    ip: input.meta.ip.slice(0, 45),
    userAgent: input.meta.userAgent.slice(0, 255),
  })
  return { id, token, ...window }
}

export const loadSession = async (token: string | undefined, now = new Date()): Promise<AuthContext | null> => {
  if (!token || token.length > 128) return null
  const [row] = await db()
    .select({
      sessionId: sessions.id,
      sessionRole: sessions.role,
      lastSeenAt: sessions.lastSeenAt,
      idleExpiresAt: sessions.idleExpiresAt,
      absoluteExpiresAt: sessions.absoluteExpiresAt,
      stepUpUntil: sessions.stepUpUntil,
      revokedAt: sessions.revokedAt,
      userId: users.id,
      name: users.name,
      username: users.username,
      role: users.role,
      status: users.status,
      mustChangePassword: users.mustChangePassword,
      producerId: producers.id,
      producerCode: producers.code,
      producerName: producers.name,
      producerStatus: producers.status,
      stationCode: stations.code,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(producers, eq(producers.id, users.producerId))
    .leftJoin(stations, eq(stations.id, sessions.stationId))
    .where(eq(sessions.tokenHash, hashToken(token)))
  if (!row) return null
  if (!sessionIsLive(row, now) || row.status !== 'active' || row.role !== row.sessionRole) return null
  if (roleNeedsProducer(row.role) && row.producerStatus !== 'active') return null
  let idleExpiresAt = row.idleExpiresAt
  if (touchIsDue(row.lastSeenAt, now)) {
    idleExpiresAt = extendIdle(now, row.absoluteExpiresAt, config().sessionPolicy)
    await db().update(sessions).set({ lastSeenAt: now, idleExpiresAt }).where(and(eq(sessions.id, row.sessionId), isNull(sessions.revokedAt)))
  }
  return {
    sessionId: row.sessionId,
    userId: row.userId,
    name: row.name,
    username: row.username,
    role: row.role,
    producer: row.producerId && row.producerCode && row.producerName ? { id: row.producerId, code: row.producerCode, name: row.producerName } : null,
    stationCode: row.stationCode,
    permissions: permissionsFor(row.role),
    mustChangePassword: row.mustChangePassword,
    stepUpUntil: row.stepUpUntil,
    idleExpiresAt,
    absoluteExpiresAt: row.absoluteExpiresAt,
  }
}

export const revokeSession = async (executor: Executor, sessionId: string, reason: string, now: Date): Promise<boolean> => {
  const [result] = await executor
    .update(sessions)
    .set({ revokedAt: now, revokedReason: reason.slice(0, 200) })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
  return result.affectedRows > 0
}

export const revokeUserSessions = async (executor: Executor, userId: string, reason: string, now: Date): Promise<number> => {
  const [result] = await executor
    .update(sessions)
    .set({ revokedAt: now, revokedReason: reason.slice(0, 200) })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
  return result.affectedRows
}

export const revokeOtherSessions = async (executor: Executor, userId: string, keepSessionId: string, reason: string, now: Date): Promise<number> => {
  const [result] = await executor
    .update(sessions)
    .set({ revokedAt: now, revokedReason: reason.slice(0, 200) })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), ne(sessions.id, keepSessionId)))
  return result.affectedRows
}

export const markStepUp = async (executor: Executor, sessionId: string, until: Date): Promise<void> => {
  await executor.update(sessions).set({ stepUpUntil: until }).where(eq(sessions.id, sessionId))
}

export const liveSessionsOf = async (executor: Executor, userId: string, now: Date) =>
  executor
    .select({
      id: sessions.id,
      createdAt: sessions.createdAt,
      lastSeenAt: sessions.lastSeenAt,
      idleExpiresAt: sessions.idleExpiresAt,
      absoluteExpiresAt: sessions.absoluteExpiresAt,
      ip: sessions.ip,
      userAgent: sessions.userAgent,
    })
    .from(sessions)
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        sql`${sessions.idleExpiresAt} > ${now}`,
        sql`${sessions.absoluteExpiresAt} > ${now}`,
      ),
    )
    .orderBy(sessions.createdAt)
