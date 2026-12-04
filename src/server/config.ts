import path from 'node:path'
import { z } from 'zod'
import type { SessionPolicy } from '@/domain/session-policy'

const schema = z.object({
  DATABASE_URL: z.string().startsWith('mysql://'),
  APP_ORIGIN: z.url(),
  SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).max(24 * 60).default(30),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().int().min(1).max(72).default(12),
  STEP_UP_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LABEL_BATCH_TOM_JERRY: z.enum(['on', 'off']).default('off'),
  SURAT_JALAN_DIR: z
    .string()
    .optional()
    .refine(value => !value || path.isAbsolute(value), 'SURAT_JALAN_DIR harus path absolut.'),
})

export type AppConfig = {
  databaseUrl: string
  appOrigin: string
  sessionPolicy: SessionPolicy
  secureCookies: boolean
  labelBatchTomJerry: boolean
  suratJalanDir: string | null
}

let cached: AppConfig | undefined

const evidenceRoot = (configured: string | undefined, mode: 'development' | 'test' | 'production'): string | null => {
  if (configured) return path.resolve(configured)
  if (mode === 'production') return null
  return path.join(process.cwd(), 'storage', mode === 'test' ? 'surat-jalan-test' : 'surat-jalan')
}

export const config = (): AppConfig => {
  if (cached) return cached
  const env = schema.parse(process.env)
  cached = {
    databaseUrl: env.DATABASE_URL,
    appOrigin: new URL(env.APP_ORIGIN).origin,
    sessionPolicy: { idleMinutes: env.SESSION_IDLE_MINUTES, absoluteHours: env.SESSION_ABSOLUTE_HOURS, stepUpMinutes: env.STEP_UP_MINUTES },
    secureCookies: new URL(env.APP_ORIGIN).protocol === 'https:',
    labelBatchTomJerry: env.LABEL_BATCH_TOM_JERRY === 'on',
    suratJalanDir: evidenceRoot(env.SURAT_JALAN_DIR, env.NODE_ENV),
  }
  return cached
}
