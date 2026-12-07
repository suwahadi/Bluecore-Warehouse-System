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
  STORAGE_DRIVER: z.enum(['disk', 's3']).default('disk'),
  RECORDING_DIR: z
    .string()
    .optional()
    .refine(value => !value || path.isAbsolute(value), 'RECORDING_DIR harus path absolut.'),
})

const s3Schema = z.object({
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('false'),
  S3_PLAYBACK: z.enum(['app', 'direct']).default('app'),
})

export type S3Playback = 'app' | 'direct'

export type S3Settings = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean; playback: S3Playback }

export type AppConfig = {
  databaseUrl: string
  appOrigin: string
  sessionPolicy: SessionPolicy
  secureCookies: boolean
  labelBatchTomJerry: boolean
  suratJalanDir: string | null
  storageDriver: 'disk' | 's3'
  recordingDir: string | null
  s3: S3Settings | null
}

let cached: AppConfig | undefined

const storageRoot = (folder: string, configured: string | undefined, mode: 'development' | 'test' | 'production'): string | null => {
  if (configured) return path.resolve(configured)
  if (mode === 'production') return null
  return path.join(process.cwd(), 'storage', mode === 'test' ? `${folder}-test` : folder)
}

const S3_INCOMPLETE = 'STORAGE_DRIVER=s3 butuh S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY.'

const DIRECT_NEEDS_HTTPS = 'S3_PLAYBACK=direct butuh S3_ENDPOINT https karena aplikasi memakai https. Pakai S3_PLAYBACK=app untuk S3 internal.'

const RENAMED_ENV: ReadonlyArray<readonly [string, string]> = [
  ['RECORDING_STORAGE', 'STORAGE_DRIVER'],
  ['RECORDING_S3_ENDPOINT', 'S3_ENDPOINT'],
  ['RECORDING_S3_REGION', 'S3_REGION'],
  ['RECORDING_S3_BUCKET', 'S3_BUCKET'],
  ['RECORDING_S3_ACCESS_KEY_ID', 'S3_ACCESS_KEY_ID'],
  ['RECORDING_S3_SECRET_ACCESS_KEY', 'S3_SECRET_ACCESS_KEY'],
  ['RECORDING_S3_FORCE_PATH_STYLE', 'S3_FORCE_PATH_STYLE'],
]

const rejectRenamedEnv = (source: Record<string, string | undefined>): void => {
  const renamed = RENAMED_ENV.find(([previous]) => source[previous] !== undefined)
  if (renamed) throw new Error(`${renamed[0]} sudah diganti ${renamed[1]}.`)
}

const isStorageEnv = (name: string): boolean => name === 'STORAGE_DRIVER' || name.startsWith('S3_')

const withoutBlankStorageEnv = (source: Record<string, string | undefined>): Record<string, string | undefined> =>
  Object.fromEntries(Object.entries(source).filter(([name, value]) => value !== '' || !isStorageEnv(name)))

export const parseS3Settings = (source: Record<string, string | undefined>): S3Settings | null => {
  const env = s3Schema.parse(withoutBlankStorageEnv(source))
  const { S3_ENDPOINT: endpoint, S3_REGION: region, S3_BUCKET: bucket, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = env
  if (!endpoint || !region || !bucket || !accessKeyId || !secretAccessKey) return null
  if (!URL.canParse(endpoint)) throw new Error('S3_ENDPOINT harus URL lengkap, misalnya https://s3.example.com.')
  return { endpoint, region, bucket, accessKeyId, secretAccessKey, forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true', playback: env.S3_PLAYBACK }
}

export const parseConfig = (source: Record<string, string | undefined>): AppConfig => {
  rejectRenamedEnv(source)
  const env = schema.parse(withoutBlankStorageEnv(source))
  const s3 = parseS3Settings(source)
  const appOrigin = new URL(env.APP_ORIGIN)
  if (env.STORAGE_DRIVER === 's3') {
    if (!s3) throw new Error(S3_INCOMPLETE)
    if (s3.playback === 'direct' && appOrigin.protocol === 'https:' && new URL(s3.endpoint).protocol !== 'https:') throw new Error(DIRECT_NEEDS_HTTPS)
  }
  return {
    databaseUrl: env.DATABASE_URL,
    appOrigin: appOrigin.origin,
    sessionPolicy: { idleMinutes: env.SESSION_IDLE_MINUTES, absoluteHours: env.SESSION_ABSOLUTE_HOURS, stepUpMinutes: env.STEP_UP_MINUTES },
    secureCookies: appOrigin.protocol === 'https:',
    labelBatchTomJerry: env.LABEL_BATCH_TOM_JERRY === 'on',
    suratJalanDir: storageRoot('surat-jalan', env.SURAT_JALAN_DIR, env.NODE_ENV),
    storageDriver: env.STORAGE_DRIVER,
    recordingDir: storageRoot('rekaman', env.RECORDING_DIR, env.NODE_ENV),
    s3,
  }
}

export const config = (): AppConfig => {
  cached ??= parseConfig(process.env)
  return cached
}
