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
  RECORDING_STORAGE: z.enum(['disk', 's3']).default('disk'),
  RECORDING_DIR: z
    .string()
    .optional()
    .refine(value => !value || path.isAbsolute(value), 'RECORDING_DIR harus path absolut.'),
  RECORDING_S3_ENDPOINT: z.string().optional(),
  RECORDING_S3_REGION: z.string().optional(),
  RECORDING_S3_BUCKET: z.string().optional(),
  RECORDING_S3_ACCESS_KEY_ID: z.string().optional(),
  RECORDING_S3_SECRET_ACCESS_KEY: z.string().optional(),
  RECORDING_S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('false'),
})

export type RecordingS3Settings = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean }

export type AppConfig = {
  databaseUrl: string
  appOrigin: string
  sessionPolicy: SessionPolicy
  secureCookies: boolean
  labelBatchTomJerry: boolean
  suratJalanDir: string | null
  recordingStorage: 'disk' | 's3'
  recordingDir: string | null
  recordingS3: RecordingS3Settings | null
}

let cached: AppConfig | undefined

const storageRoot = (folder: string, configured: string | undefined, mode: 'development' | 'test' | 'production'): string | null => {
  if (configured) return path.resolve(configured)
  if (mode === 'production') return null
  return path.join(process.cwd(), 'storage', mode === 'test' ? `${folder}-test` : folder)
}

const S3_INCOMPLETE = 'RECORDING_STORAGE=s3 butuh RECORDING_S3_ENDPOINT, RECORDING_S3_REGION, RECORDING_S3_BUCKET, RECORDING_S3_ACCESS_KEY_ID, dan RECORDING_S3_SECRET_ACCESS_KEY.'

const s3Settings = (env: z.infer<typeof schema>): RecordingS3Settings | null => {
  const { RECORDING_S3_ENDPOINT: endpoint, RECORDING_S3_REGION: region, RECORDING_S3_BUCKET: bucket, RECORDING_S3_ACCESS_KEY_ID: accessKeyId, RECORDING_S3_SECRET_ACCESS_KEY: secretAccessKey } = env
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return null
  if (!URL.canParse(endpoint)) throw new Error('RECORDING_S3_ENDPOINT harus URL lengkap, misalnya https://s3.example.com.')
  return { endpoint, region, bucket, accessKeyId, secretAccessKey, forcePathStyle: env.RECORDING_S3_FORCE_PATH_STYLE === 'true' }
}

export const parseConfig = (source: Record<string, string | undefined>): AppConfig => {
  const env = schema.parse(source)
  const recordingS3 = s3Settings(env)
  if (env.RECORDING_STORAGE === 's3' && !recordingS3) throw new Error(S3_INCOMPLETE)
  return {
    databaseUrl: env.DATABASE_URL,
    appOrigin: new URL(env.APP_ORIGIN).origin,
    sessionPolicy: { idleMinutes: env.SESSION_IDLE_MINUTES, absoluteHours: env.SESSION_ABSOLUTE_HOURS, stepUpMinutes: env.STEP_UP_MINUTES },
    secureCookies: new URL(env.APP_ORIGIN).protocol === 'https:',
    labelBatchTomJerry: env.LABEL_BATCH_TOM_JERRY === 'on',
    suratJalanDir: storageRoot('surat-jalan', env.SURAT_JALAN_DIR, env.NODE_ENV),
    recordingStorage: env.RECORDING_STORAGE,
    recordingDir: storageRoot('rekaman', env.RECORDING_DIR, env.NODE_ENV),
    recordingS3,
  }
}

export const config = (): AppConfig => {
  cached ??= parseConfig(process.env)
  return cached
}
