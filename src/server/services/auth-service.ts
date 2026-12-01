import { eq } from 'drizzle-orm'
import { assertCanSignIn } from '@/domain/account'
import { normalizeUsername, passwordProblem } from '@/domain/credentials'
import { AppError, isAppError, rateLimited } from '@/domain/errors'
import { permissionsFor } from '@/domain/permissions'
import { stepUpUntil } from '@/domain/session-policy'
import { recordAudit, type RequestMeta } from '../audit'
import { config } from '../config'
import { db } from '../db/client'
import { producers, stations, users } from '../db/schema'
import { clearRateWindow, hitRateWindow, passwordFailureKey, readRateWindow } from '../rate-limit'
import { burnPasswordCheck, hashPassword, verifyPassword } from '../security'
import { sessionUser } from '../session-view'
import { markStepUp, openSession, revokeOtherSessions, revokeSession, type AuthContext, type OpenedSession } from '../sessions'

export const LOGIN_IP_LIMIT = { attempts: 20, windowSeconds: 300 }
export const PASSWORD_FAILURE_LIMIT = { failures: 10, windowSeconds: 900 }

const assertNotLocked = async (key: string, now: Date): Promise<void> => {
  const window = await readRateWindow(db(), key, PASSWORD_FAILURE_LIMIT.windowSeconds, now)
  if (window.count >= PASSWORD_FAILURE_LIMIT.failures) throw rateLimited(window.retryAfterSeconds)
}

const recordFailure = (key: string, now: Date) => hitRateWindow(db(), key, PASSWORD_FAILURE_LIMIT.windowSeconds, now)

const findAccount = async (username: string) => {
  const [row] = await db()
    .select({
      id: users.id,
      name: users.name,
      username: users.username,
      role: users.role,
      status: users.status,
      passwordHash: users.passwordHash,
      mustChangePassword: users.mustChangePassword,
      producerId: producers.id,
      producerCode: producers.code,
      producerName: producers.name,
      producerStatus: producers.status,
      stationId: stations.id,
      stationCode: stations.code,
      stationStatus: stations.status,
    })
    .from(users)
    .leftJoin(producers, eq(producers.id, users.producerId))
    .leftJoin(stations, eq(stations.id, users.defaultStationId))
    .where(eq(users.username, username))
  return row ?? null
}

export type LoginResult = {
  session: OpenedSession
  user: ReturnType<typeof sessionUser>
  permissions: string[]
  mustChangePassword: boolean
}

export const loginWithPassword = async (input: { username: string; password: string }, meta: RequestMeta, now = new Date()): Promise<LoginResult> => {
  const username = normalizeUsername(input.username)
  if (!username || !input.password) throw new AppError('VALIDATION_FAILED', { message: 'Isi username dan password.' })
  const ipWindow = await hitRateWindow(db(), `login:ip:${meta.ip}`, LOGIN_IP_LIMIT.windowSeconds, now)
  if (ipWindow.count > LOGIN_IP_LIMIT.attempts) throw rateLimited(ipWindow.retryAfterSeconds)
  const key = passwordFailureKey(username)
  await assertNotLocked(key, now)
  const account = await findAccount(username)
  const passwordOk = account ? await verifyPassword(account.passwordHash, input.password) : await burnPasswordCheck(input.password)
  try {
    if (!account || !passwordOk) throw new AppError('INVALID_CREDENTIALS')
    assertCanSignIn({ status: account.status, role: account.role, producerStatus: account.producerStatus })
  } catch (error) {
    if (!passwordOk) await recordFailure(key, now)
    await recordAudit(db(), meta, {
      action: 'auth.login',
      outcome: 'failed',
      actorUserId: account?.id ?? null,
      targetType: 'username',
      targetId: username.slice(0, 64),
      reason: isAppError(error) ? error.code : 'UNKNOWN',
    }, now)
    throw error
  }
  const signedIn = account as NonNullable<typeof account>
  await clearRateWindow(db(), key)
  const stationId = signedIn.stationStatus === 'active' ? signedIn.stationId : null
  const session = await db().transaction(async tx => {
    const opened = await openSession(tx, { userId: signedIn.id, role: signedIn.role, stationId, meta, now })
    await tx.update(users).set({ lastLoginAt: now }).where(eq(users.id, signedIn.id))
    await recordAudit(tx, meta, { action: 'auth.login', outcome: 'success', actorUserId: signedIn.id, actorSessionId: opened.id, targetType: 'username', targetId: username }, now)
    return opened
  })
  return {
    session,
    user: sessionUser({
      userId: signedIn.id,
      name: signedIn.name,
      username: signedIn.username,
      role: signedIn.role,
      producer: signedIn.producerId && signedIn.producerCode && signedIn.producerName ? { id: signedIn.producerId, code: signedIn.producerCode, name: signedIn.producerName } : null,
      stationCode: stationId ? signedIn.stationCode : null,
    }),
    permissions: permissionsFor(signedIn.role),
    mustChangePassword: signedIn.mustChangePassword,
  }
}

export const logout = async (ctx: AuthContext, meta: RequestMeta, now = new Date()): Promise<void> => {
  await db().transaction(async tx => {
    await revokeSession(tx, ctx.sessionId, 'logout', now)
    await recordAudit(tx, meta, { action: 'auth.logout', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'session', targetId: ctx.sessionId }, now)
  })
}

const checkOwnPassword = async (ctx: AuthContext, password: string, action: 'auth.password_changed' | 'auth.step_up', meta: RequestMeta, now: Date): Promise<void> => {
  const key = passwordFailureKey(ctx.username)
  await assertNotLocked(key, now)
  const [row] = await db().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, ctx.userId))
  if (!row) throw new AppError('UNAUTHENTICATED')
  if (await verifyPassword(row.passwordHash, password)) {
    await clearRateWindow(db(), key)
    return
  }
  await recordFailure(key, now)
  await recordAudit(db(), meta, {
    action,
    outcome: 'failed',
    actorUserId: ctx.userId,
    actorSessionId: ctx.sessionId,
    targetType: 'user',
    targetId: ctx.userId,
    reason: 'PASSWORD_INVALID',
  }, now)
  throw new AppError('PASSWORD_INVALID')
}

export const changeOwnPassword = async (ctx: AuthContext, input: { currentPassword: string; newPassword: string }, meta: RequestMeta, now = new Date()): Promise<number> => {
  const problem = passwordProblem(input.newPassword, ctx.username)
  if (problem) throw new AppError('VALIDATION_FAILED', { message: problem, fields: { newPassword: problem } })
  if (input.newPassword === input.currentPassword) {
    const message = 'Password baru harus berbeda dari password saat ini.'
    throw new AppError('VALIDATION_FAILED', { message, fields: { newPassword: message } })
  }
  await checkOwnPassword(ctx, input.currentPassword, 'auth.password_changed', meta, now)
  const passwordHash = await hashPassword(input.newPassword)
  return db().transaction(async tx => {
    const [row] = await tx.select({ version: users.version }).from(users).where(eq(users.id, ctx.userId)).for('update')
    if (!row) throw new AppError('UNAUTHENTICATED')
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false, passwordChangedAt: now, version: row.version + 1, updatedAt: now, updatedBy: ctx.userId })
      .where(eq(users.id, ctx.userId))
    const otherSessionsRevoked = await revokeOtherSessions(tx, ctx.userId, ctx.sessionId, 'password_changed', now)
    await recordAudit(tx, meta, {
      action: 'auth.password_changed',
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'user',
      targetId: ctx.userId,
      after: { forced: ctx.mustChangePassword, otherSessionsRevoked },
    }, now)
    return otherSessionsRevoked
  })
}

export const confirmPassword = async (ctx: AuthContext, password: string, meta: RequestMeta, now = new Date()): Promise<Date> => {
  if (ctx.role === 'staff') throw new AppError('FORBIDDEN')
  await checkOwnPassword(ctx, password, 'auth.step_up', meta, now)
  const until = stepUpUntil(now, config().sessionPolicy, ctx.absoluteExpiresAt)
  await db().transaction(async tx => {
    await markStepUp(tx, ctx.sessionId, until)
    await recordAudit(tx, meta, { action: 'auth.step_up', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'session', targetId: ctx.sessionId }, now)
  })
  return until
}
