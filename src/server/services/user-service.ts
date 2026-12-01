import { and, asc, desc, eq, gt, isNull, like, or, sql, type SQL } from 'drizzle-orm'
import { assertNotSelf, assertProducerAdminRemains, assertSuperadminRemains, canManage, canView, type AccountRef, type AccountStatus } from '@/domain/account'
import { passwordProblem } from '@/domain/credentials'
import { AppError } from '@/domain/errors'
import { roleNeedsProducer, type Role } from '@/domain/roles'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor, type Transaction } from '../db/client'
import { rethrowDuplicate } from '../db-errors'
import { auditEvents, producers, sessions, stations, users } from '../db/schema'
import { requireStepUp } from '../guards'
import { clearRateWindow, passwordFailureKey } from '../rate-limit'
import { hashPassword, newId } from '../security'
import { liveSessionsOf, revokeSession, revokeUserSessions, type AuthContext } from '../sessions'

export type UserSummary = {
  id: string
  name: string
  username: string
  email: string | null
  phone: string | null
  role: Role
  status: AccountStatus
  producer: { id: string; code: string; name: string } | null
  station: { id: string; code: string; name: string } | null
  mustChangePassword: boolean
  passwordChangedAt: string
  lastLoginAt: string | null
  version: number
  createdAt: string
  updatedAt: string
}

const summaryColumns = {
  id: users.id,
  name: users.name,
  username: users.username,
  email: users.email,
  phone: users.phone,
  role: users.role,
  status: users.status,
  mustChangePassword: users.mustChangePassword,
  passwordChangedAt: users.passwordChangedAt,
  lastLoginAt: users.lastLoginAt,
  version: users.version,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
  producerId: producers.id,
  producerCode: producers.code,
  producerName: producers.name,
  stationId: stations.id,
  stationCode: stations.code,
  stationName: stations.name,
}

type SummaryRow = {
  id: string
  name: string
  username: string
  email: string | null
  phone: string | null
  role: Role
  status: AccountStatus
  mustChangePassword: boolean
  passwordChangedAt: Date
  lastLoginAt: Date | null
  version: number
  createdAt: Date
  updatedAt: Date
  producerId: string | null
  producerCode: string | null
  producerName: string | null
  stationId: string | null
  stationCode: string | null
  stationName: string | null
}

const toSummary = (row: SummaryRow): UserSummary => ({
  id: row.id,
  name: row.name,
  username: row.username,
  email: row.email,
  phone: row.phone,
  role: row.role,
  status: row.status,
  producer: row.producerId && row.producerCode && row.producerName ? { id: row.producerId, code: row.producerCode, name: row.producerName } : null,
  station: row.stationId && row.stationCode && row.stationName ? { id: row.stationId, code: row.stationCode, name: row.stationName } : null,
  mustChangePassword: row.mustChangePassword,
  passwordChangedAt: row.passwordChangedAt.toISOString(),
  lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  version: row.version,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
})

const summaryQuery = (executor: Executor) =>
  executor
    .select(summaryColumns)
    .from(users)
    .leftJoin(producers, eq(producers.id, users.producerId))
    .leftJoin(stations, eq(stations.id, users.defaultStationId))

const actorRef = (ctx: AuthContext): AccountRef => ({ role: ctx.role, producerId: ctx.producer?.id ?? null })

const visibleTo = (ctx: AuthContext): SQL | undefined => {
  if (ctx.role === 'superadmin') return undefined
  return ctx.role === 'admin' && ctx.producer ? eq(users.producerId, ctx.producer.id) : sql`false`
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, match => `\\${match}`)

const encodeCursor = (name: string, id: string) => Buffer.from(JSON.stringify([name, id])).toString('base64url')

const decodeCursor = (cursor: string): [string, string] => {
  try {
    const value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    if (Array.isArray(value) && value.length === 2 && value.every(part => typeof part === 'string')) return value as [string, string]
  } catch {
    throw new AppError('VALIDATION_FAILED', { fields: { cursor: 'Cursor tidak valid.' } })
  }
  throw new AppError('VALIDATION_FAILED', { fields: { cursor: 'Cursor tidak valid.' } })
}

export const listUsers = async (
  ctx: AuthContext,
  query: { q?: string; role?: Role; status?: AccountStatus; producerId?: string; cursor?: string; limit: number },
) => {
  const conditions: SQL[] = []
  const scope = visibleTo(ctx)
  if (scope) conditions.push(scope)
  if (query.q) {
    const pattern = `%${escapeLike(query.q)}%`
    conditions.push(or(like(users.name, pattern), like(users.username, pattern), like(users.email, pattern)) as SQL)
  }
  if (query.role) conditions.push(eq(users.role, query.role))
  if (query.status) conditions.push(eq(users.status, query.status))
  if (query.producerId) conditions.push(eq(users.producerId, query.producerId))
  if (query.cursor) {
    const [name, id] = decodeCursor(query.cursor)
    conditions.push(or(gt(users.name, name), and(eq(users.name, name), gt(users.id, id))) as SQL)
  }
  const rows = await summaryQuery(db())
    .where(and(...conditions))
    .orderBy(asc(users.name), asc(users.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit).map(toSummary)
  const last = page.at(-1)
  return { items: page, nextCursor: rows.length > query.limit && last ? encodeCursor(last.name, last.id) : null }
}

export const listAllUsers = async (ctx: AuthContext): Promise<UserSummary[]> => {
  const users: UserSummary[] = []
  let cursor: string | undefined
  do {
    const page = await listUsers(ctx, { cursor, limit: 100 })
    users.push(...page.items)
    cursor = page.nextCursor ?? undefined
  } while (cursor)
  return users
}

const findVisibleSummary = async (executor: Executor, ctx: AuthContext, id: string): Promise<UserSummary> => {
  const [row] = await summaryQuery(executor).where(and(eq(users.id, id), visibleTo(ctx)))
  if (!row) throw new AppError('NOT_FOUND')
  return toSummary(row)
}

const isoSession = (row: Awaited<ReturnType<typeof liveSessionsOf>>[number]) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  lastSeenAt: row.lastSeenAt.toISOString(),
  idleExpiresAt: row.idleExpiresAt.toISOString(),
  absoluteExpiresAt: row.absoluteExpiresAt.toISOString(),
})

export const getUserDetail = async (ctx: AuthContext, id: string, now = new Date()) => {
  const user = await findVisibleSummary(db(), ctx, id)
  const liveSessions = await liveSessionsOf(db(), id, now)
  const recentAudit = await db()
    .select({ id: auditEvents.id, occurredAt: auditEvents.occurredAt, action: auditEvents.action, outcome: auditEvents.outcome, actorUserId: auditEvents.actorUserId, reason: auditEvents.reason })
    .from(auditEvents)
    .where(or(and(eq(auditEvents.targetType, 'user'), eq(auditEvents.targetId, id)), eq(auditEvents.actorUserId, id)))
    .orderBy(desc(auditEvents.id))
    .limit(20)
  return {
    user,
    sessions: liveSessions.map(isoSession),
    recentAudit: recentAudit.map(row => ({ ...row, occurredAt: row.occurredAt.toISOString() })),
  }
}

const readUser = async (executor: Executor, id: string) => {
  const [row] = await executor.select().from(users).where(eq(users.id, id))
  if (!row) throw new AppError('NOT_FOUND')
  return row
}

const lockUser = async (tx: Transaction, id: string) => {
  const [row] = await tx.select().from(users).where(eq(users.id, id)).for('update')
  if (!row) throw new AppError('NOT_FOUND')
  return row
}

const assertManageable = (ctx: AuthContext, target: AccountRef): void => {
  if (!canView(actorRef(ctx), target)) throw new AppError('NOT_FOUND')
  if (!canManage(actorRef(ctx), target)) throw new AppError('OUT_OF_SCOPE')
}

export const lockActiveSuperadminIds = async (tx: Transaction): Promise<string[]> => {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'superadmin'), eq(users.status, 'active')))
    .orderBy(asc(users.id))
    .for('update')
  return rows.map(row => row.id)
}

const lockActiveAdminIds = async (tx: Transaction, producerId: string | null): Promise<string[]> => {
  if (!producerId) return []
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.status, 'active'), eq(users.producerId, producerId)))
    .orderBy(asc(users.id))
    .for('update')
  return rows.map(row => row.id)
}

const producerNameOf = async (executor: Executor, producerId: string | null): Promise<string> => {
  if (!producerId) return 'produsen ini'
  const [row] = await executor.select({ name: producers.name }).from(producers).where(eq(producers.id, producerId))
  return row?.name ?? 'produsen ini'
}

const lockForPrivilegeChange = async (tx: Transaction, id: string) => {
  const before = await readUser(tx, id)
  const superadminIds = await lockActiveSuperadminIds(tx)
  const adminIds = await lockActiveAdminIds(tx, before.producerId)
  const target = await lockUser(tx, id)
  if (target.producerId !== before.producerId) throw new AppError('VERSION_CONFLICT')
  return { target, superadminIds, adminIds }
}

const assertKeepsLeaders = async (
  tx: Transaction,
  target: { id: string; producerId: string | null },
  locked: { superadminIds: string[]; adminIds: string[] },
  after: { role: Role; producerId: string | null; status: AccountStatus },
): Promise<void> => {
  const staysActive = after.status === 'active'
  if (locked.superadminIds.includes(target.id) && !(staysActive && after.role === 'superadmin')) assertSuperadminRemains(locked.superadminIds.length - 1)
  if (locked.adminIds.includes(target.id) && !(staysActive && after.role === 'admin' && after.producerId === target.producerId)) {
    assertProducerAdminRemains(locked.adminIds.length - 1, await producerNameOf(tx, target.producerId))
  }
}

const assertActiveProducer = async (executor: Executor, producerId: string | null): Promise<void> => {
  const message = 'Pilih produsen yang aktif.'
  if (!producerId) throw new AppError('VALIDATION_FAILED', { message, fields: { producerId: message } })
  const [row] = await executor.select({ status: producers.status }).from(producers).where(eq(producers.id, producerId))
  if (!row || row.status !== 'active') throw new AppError('VALIDATION_FAILED', { message, fields: { producerId: message } })
}

const assertAssignableStation = async (executor: Executor, role: Role, producerId: string | null, stationId: string | null | undefined): Promise<void> => {
  if (!stationId) return
  const fail = (message: string) => new AppError('VALIDATION_FAILED', { message, fields: { defaultStationId: message } })
  if (role !== 'staff') throw fail('Stasiun bawaan hanya untuk staf.')
  const [station] = await executor.select({ status: stations.status, producerId: stations.producerId }).from(stations).where(eq(stations.id, stationId))
  if (!station || station.status !== 'active' || station.producerId !== producerId) throw fail('Stasiun tidak ditemukan, nonaktif, atau milik produsen lain.')
}

const assertPassword = (password: string, username: string, field: string): void => {
  const problem = passwordProblem(password, username)
  if (problem) throw new AppError('VALIDATION_FAILED', { message: problem, fields: { [field]: problem } })
}

const assertVersion = (current: number, expected: number) => {
  if (current !== expected) throw new AppError('VERSION_CONFLICT')
}

const requestedProducer = (ctx: AuthContext, role: Role, producerId: string | null | undefined, fallback: string | null): string | null => {
  if (!roleNeedsProducer(role)) {
    if (producerId) throw new AppError('VALIDATION_FAILED', { message: 'Superadmin tidak terikat produsen.', fields: { producerId: 'Superadmin tidak terikat produsen.' } })
    return null
  }
  if (ctx.role === 'admin') {
    if (producerId && producerId !== ctx.producer?.id) throw new AppError('OUT_OF_SCOPE')
    return ctx.producer?.id ?? null
  }
  return producerId ?? fallback
}

const ACCOUNT_DUPLICATES = {
  users_username_unique: ['username', 'Username sudah dipakai akun lain.'] as [string, string],
  users_email_unique: ['email', 'Email sudah digunakan akun lain.'] as [string, string],
  users_phone_unique: ['phone', 'Nomor HP sudah dipakai akun lain.'] as [string, string],
}

export const createUser = async (
  ctx: AuthContext,
  input: { name: string; username: string; password: string; role: Role; producerId?: string | null; email?: string | null; phone?: string | null; defaultStationId?: string | null; status: 'active' | 'invited' },
  meta: RequestMeta,
  now = new Date(),
): Promise<UserSummary> => {
  const producerId = requestedProducer(ctx, input.role, input.producerId, null)
  const target = { role: input.role, producerId }
  if (!canManage(actorRef(ctx), target)) throw new AppError('OUT_OF_SCOPE')
  if (input.role === 'superadmin') requireStepUp(ctx, now)
  assertPassword(input.password, input.username, 'password')
  const passwordHash = await hashPassword(input.password)
  const id = newId()
  await db()
    .transaction(async tx => {
      if (roleNeedsProducer(input.role)) await assertActiveProducer(tx, producerId)
      await assertAssignableStation(tx, input.role, producerId, input.defaultStationId)
      await tx.insert(users).values({
        id,
        name: input.name,
        username: input.username,
        email: input.email ?? null,
        phone: input.phone ?? null,
        role: input.role,
        producerId,
        status: input.status,
        defaultStationId: input.defaultStationId ?? null,
        passwordHash,
        mustChangePassword: true,
        passwordChangedAt: now,
        createdAt: now,
        createdBy: ctx.userId,
        updatedAt: now,
        updatedBy: ctx.userId,
      })
      await recordAudit(tx, meta, {
        action: 'user.created',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'user',
        targetId: id,
        after: { name: input.name, username: input.username, role: input.role, producerId, email: input.email ?? null, phone: input.phone ?? null, defaultStationId: input.defaultStationId ?? null, status: input.status },
      }, now)
    })
    .catch(error => rethrowDuplicate(error, ACCOUNT_DUPLICATES))
  return findVisibleSummary(db(), ctx, id)
}

export const updateUser = async (
  ctx: AuthContext,
  id: string,
  input: { version: number; name?: string; username?: string; email?: string | null; phone?: string | null; defaultStationId?: string | null },
  meta: RequestMeta,
  now = new Date(),
): Promise<UserSummary> => {
  await db()
    .transaction(async tx => {
      const target = await lockUser(tx, id)
      assertManageable(ctx, target)
      assertVersion(target.version, input.version)
      if (input.defaultStationId !== undefined) await assertAssignableStation(tx, target.role, target.producerId, input.defaultStationId)
      const changes = {
        ...(input.name !== undefined && input.name !== target.name ? { name: input.name } : {}),
        ...(input.username !== undefined && input.username !== target.username ? { username: input.username } : {}),
        ...(input.email !== undefined && input.email !== target.email ? { email: input.email } : {}),
        ...(input.phone !== undefined && input.phone !== target.phone ? { phone: input.phone } : {}),
        ...(input.defaultStationId !== undefined && input.defaultStationId !== target.defaultStationId ? { defaultStationId: input.defaultStationId } : {}),
      }
      if (Object.keys(changes).length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Tidak ada data yang berubah.' })
      await tx.update(users).set({ ...changes, version: target.version + 1, updatedAt: now, updatedBy: ctx.userId }).where(eq(users.id, id))
      const before = Object.fromEntries(Object.keys(changes).map(key => [key, target[key as keyof typeof changes]]))
      await recordAudit(tx, meta, { action: 'user.updated', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'user', targetId: id, before, after: changes }, now)
    })
    .catch(error => rethrowDuplicate(error, ACCOUNT_DUPLICATES))
  return findVisibleSummary(db(), ctx, id)
}

export const changeUserRole = async (
  ctx: AuthContext,
  id: string,
  input: { version: number; role: Role; producerId?: string | null; reason: string },
  meta: RequestMeta,
  now = new Date(),
): Promise<UserSummary> => {
  assertNotSelf(ctx.userId, id)
  await db().transaction(async tx => {
    const { target, ...locked } = await lockForPrivilegeChange(tx, id)
    assertManageable(ctx, target)
    assertVersion(target.version, input.version)
    const producerId = requestedProducer(ctx, input.role, input.producerId, target.producerId)
    const after = { role: input.role, producerId }
    if (!canManage(actorRef(ctx), after)) throw new AppError('OUT_OF_SCOPE')
    if (target.role === after.role && target.producerId === after.producerId) {
      throw new AppError('VALIDATION_FAILED', { fields: { role: 'Peran dan produsen sama dengan sekarang.' } })
    }
    if (target.role === 'superadmin' || after.role === 'superadmin') requireStepUp(ctx, now)
    if (roleNeedsProducer(after.role)) await assertActiveProducer(tx, producerId)
    await assertKeepsLeaders(tx, target, locked, { ...after, status: target.status })
    const keepsStation = after.role === 'staff' && after.producerId === target.producerId
    await tx
      .update(users)
      .set({
        role: after.role,
        producerId,
        ...(keepsStation ? {} : { defaultStationId: null }),
        version: target.version + 1,
        updatedAt: now,
        updatedBy: ctx.userId,
      })
      .where(eq(users.id, id))
    const sessionsRevoked = await revokeUserSessions(tx, id, 'role_changed', now)
    await recordAudit(tx, meta, {
      action: 'user.role_changed',
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'user',
      targetId: id,
      reason: input.reason,
      before: { role: target.role, producerId: target.producerId },
      after: { role: after.role, producerId, sessionsRevoked },
    }, now)
  })
  return findVisibleSummary(db(), ctx, id)
}

export const deactivateUser = async (ctx: AuthContext, id: string, input: { version: number; reason: string }, meta: RequestMeta, now = new Date()): Promise<UserSummary> => {
  assertNotSelf(ctx.userId, id)
  await db().transaction(async tx => {
    const { target, ...locked } = await lockForPrivilegeChange(tx, id)
    assertManageable(ctx, target)
    assertVersion(target.version, input.version)
    if (target.status === 'inactive') throw new AppError('VALIDATION_FAILED', { message: 'Akun ini sudah nonaktif.' })
    if (target.role === 'superadmin') requireStepUp(ctx, now)
    await assertKeepsLeaders(tx, target, locked, { role: target.role, producerId: target.producerId, status: 'inactive' })
    await tx.update(users).set({ status: 'inactive', version: target.version + 1, updatedAt: now, updatedBy: ctx.userId }).where(eq(users.id, id))
    const sessionsRevoked = await revokeUserSessions(tx, id, 'deactivated', now)
    await recordAudit(tx, meta, {
      action: 'user.deactivated',
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'user',
      targetId: id,
      reason: input.reason,
      before: { status: target.status },
      after: { status: 'inactive', sessionsRevoked },
    }, now)
  })
  return findVisibleSummary(db(), ctx, id)
}

export const activateUser = async (ctx: AuthContext, id: string, input: { version: number; reason: string }, meta: RequestMeta, now = new Date()): Promise<UserSummary> => {
  await db().transaction(async tx => {
    const target = await lockUser(tx, id)
    assertManageable(ctx, target)
    assertVersion(target.version, input.version)
    if (target.status === 'active') throw new AppError('VALIDATION_FAILED', { message: 'Akun ini sudah aktif.' })
    if (target.role === 'superadmin') requireStepUp(ctx, now)
    await tx.update(users).set({ status: 'active', version: target.version + 1, updatedAt: now, updatedBy: ctx.userId }).where(eq(users.id, id))
    await recordAudit(tx, meta, {
      action: 'user.activated',
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'user',
      targetId: id,
      reason: input.reason,
      before: { status: target.status },
      after: { status: 'active' },
    }, now)
  })
  return findVisibleSummary(db(), ctx, id)
}

export const resetUserPassword = async (ctx: AuthContext, id: string, input: { password: string; reason: string }, meta: RequestMeta, now = new Date()): Promise<UserSummary> => {
  assertNotSelf(ctx.userId, id)
  const current = await readUser(db(), id)
  assertManageable(ctx, current)
  if (current.role === 'superadmin') requireStepUp(ctx, now)
  assertPassword(input.password, current.username, 'password')
  const passwordHash = await hashPassword(input.password)
  await db().transaction(async tx => {
    const target = await lockUser(tx, id)
    assertManageable(ctx, target)
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: true, passwordChangedAt: now, version: target.version + 1, updatedAt: now, updatedBy: ctx.userId })
      .where(eq(users.id, id))
    await clearRateWindow(tx, passwordFailureKey(target.username))
    const sessionsRevoked = await revokeUserSessions(tx, id, 'password_reset', now)
    await recordAudit(tx, meta, {
      action: 'user.password_reset',
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'user',
      targetId: id,
      reason: input.reason,
      after: { mustChangePassword: true, sessionsRevoked },
    }, now)
  })
  return findVisibleSummary(db(), ctx, id)
}

export const userSessions = async (ctx: AuthContext, id: string, now = new Date()) => {
  await findVisibleSummary(db(), ctx, id)
  return (await liveSessionsOf(db(), id, now)).map(isoSession)
}

export const revokeSessionById = async (ctx: AuthContext, sessionId: string, input: { reason: string }, meta: RequestMeta, now = new Date()): Promise<void> => {
  await db().transaction(async tx => {
    const [target] = await tx
      .select({ id: sessions.id, userId: sessions.userId, revokedAt: sessions.revokedAt, role: users.role, producerId: users.producerId })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)))
      .for('update')
    if (!target) throw new AppError('NOT_FOUND')
    assertManageable(ctx, target)
    await revokeSession(tx, sessionId, input.reason, now)
    await recordAudit(tx, meta, {
      action: 'auth.session_revoked',
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'session',
      targetId: sessionId,
      reason: input.reason,
      after: { userId: target.userId },
    }, now)
  })
}
