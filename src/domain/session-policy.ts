export type SessionPolicy = {
  idleMinutes: number
  absoluteHours: number
  stepUpMinutes: number
}

export type SessionWindow = {
  idleExpiresAt: Date
  absoluteExpiresAt: Date
}

const MINUTE = 60_000
export const TOUCH_INTERVAL_MS = MINUTE

export const openSessionWindow = (now: Date, policy: SessionPolicy): SessionWindow => {
  const absoluteExpiresAt = new Date(now.getTime() + policy.absoluteHours * 60 * MINUTE)
  return { absoluteExpiresAt, idleExpiresAt: earliest(new Date(now.getTime() + policy.idleMinutes * MINUTE), absoluteExpiresAt) }
}

export const extendIdle = (now: Date, absoluteExpiresAt: Date, policy: SessionPolicy): Date =>
  earliest(new Date(now.getTime() + policy.idleMinutes * MINUTE), absoluteExpiresAt)

export const sessionIsLive = (window: SessionWindow & { revokedAt: Date | null }, now: Date): boolean =>
  window.revokedAt === null && now < window.idleExpiresAt && now < window.absoluteExpiresAt

export const touchIsDue = (lastSeenAt: Date, now: Date): boolean => now.getTime() - lastSeenAt.getTime() >= TOUCH_INTERVAL_MS

export const stepUpUntil = (now: Date, policy: SessionPolicy, absoluteExpiresAt: Date): Date =>
  earliest(new Date(now.getTime() + policy.stepUpMinutes * MINUTE), absoluteExpiresAt)

export const stepUpIsFresh = (until: Date | null, now: Date): boolean => until !== null && now < until

const earliest = (a: Date, b: Date): Date => (a < b ? a : b)
