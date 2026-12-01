import { eq, sql } from 'drizzle-orm'
import type { Executor } from './db/client'
import { rateLimits } from './db/schema'

export type RateWindow = { count: number; retryAfterSeconds: number }

export const passwordFailureKey = (username: string): string => `password:${username.slice(0, 64)}`

const windowStartCutoff = (now: Date, windowSeconds: number) => new Date(now.getTime() - windowSeconds * 1000)

const remainingSeconds = (windowStart: Date, now: Date, windowSeconds: number) =>
  Math.max(1, Math.ceil((windowStart.getTime() + windowSeconds * 1000 - now.getTime()) / 1000))

export const readRateWindow = async (executor: Executor, key: string, windowSeconds: number, now: Date): Promise<RateWindow> => {
  const [row] = await executor.select().from(rateLimits).where(eq(rateLimits.bucketKey, key))
  if (!row || row.windowStart < windowStartCutoff(now, windowSeconds)) return { count: 0, retryAfterSeconds: 0 }
  return { count: row.count, retryAfterSeconds: remainingSeconds(row.windowStart, now, windowSeconds) }
}

export const hitRateWindow = async (executor: Executor, key: string, windowSeconds: number, now: Date): Promise<RateWindow> => {
  const cutoff = windowStartCutoff(now, windowSeconds)
  await executor
    .insert(rateLimits)
    .values({ bucketKey: key, windowStart: now, count: 1 })
    .onDuplicateKeyUpdate({
      set: {
        count: sql`if(${rateLimits.windowStart} < ${cutoff}, 1, ${rateLimits.count} + 1)`,
        windowStart: sql`if(${rateLimits.windowStart} < ${cutoff}, ${now}, ${rateLimits.windowStart})`,
      },
    })
  return readRateWindow(executor, key, windowSeconds, now)
}

export const clearRateWindow = async (executor: Executor, key: string): Promise<void> => {
  await executor.delete(rateLimits).where(eq(rateLimits.bucketKey, key))
}
