import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { AppError } from '@/domain/errors'
import { playExpiresAt } from '@/domain/recordings/rules'
import { config } from '../config'
import { resolveInside } from './paths'
import { s3RecordingStore } from './recordings-s3'

export type ByteRange = { start: number; end: number }

export type RecordingStore = {
  put(key: string, body: Readable, bytes: number): Promise<void>
  open(key: string, range?: ByteRange): Promise<Readable | null>
  size(key: string): Promise<number | null>
  remove(key: string): Promise<void>
  playUrl(recordingId: string, key: string, now: Date): Promise<{ url: string; expiresAt: string }>
}

const errorCode = (error: unknown): string | undefined => (typeof error === 'object' && error !== null ? (error as { code?: string }).code : undefined)

const missing = (error: unknown): boolean => errorCode(error) === 'ENOENT'

const BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY'])
const RENAME_ATTEMPTS = 5

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

const moveIntoPlace = async (part: string, destination: string, bytes: number, currentSize: () => Promise<number | null>): Promise<void> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(part, destination)
    } catch (error) {
      if (!BUSY_CODES.has(errorCode(error) ?? '')) throw error
      if (attempt >= RENAME_ATTEMPTS) {
        if ((await currentSize()) !== bytes) throw error
        return rm(part, { force: true })
      }
      await pause(attempt * 20)
    }
  }
}

export const diskRecordingStore = (root: string): RecordingStore => {
  const base = path.resolve(root)
  const target = (key: string): string => {
    const resolved = resolveInside(base, key)
    if (!resolved) throw new AppError('INTERNAL', { message: 'Kunci file rekaman tidak valid.' })
    return resolved
  }
  const size = async (key: string): Promise<number | null> => {
    try {
      return (await stat(target(key))).size
    } catch (error) {
      if (missing(error)) return null
      throw error
    }
  }
  return {
    put: async (key, body, bytes) => {
      const destination = target(key)
      const part = `${destination}.${randomUUID()}.part`
      await mkdir(path.dirname(destination), { recursive: true })
      try {
        await pipeline(body, createWriteStream(part, { flags: 'wx' }))
        await moveIntoPlace(part, destination, bytes, () => size(key))
      } catch (error) {
        await rm(part, { force: true })
        throw error
      }
    },
    open: async (key, range) => {
      const file = target(key)
      if ((await size(key)) === null) return null
      return createReadStream(file, range ? { start: range.start, end: range.end } : {})
    },
    size,
    remove: async key => {
      await rm(target(key), { force: true })
    },
    playUrl: async (recordingId, _key, now) => ({ url: `/api/v1/recordings/${recordingId}/file`, expiresAt: playExpiresAt(now) }),
  }
}

export const recordingStore = (): RecordingStore => {
  const settings = config()
  if (settings.recordingStorage === 's3') {
    if (!settings.recordingS3) throw new AppError('INTERNAL', { message: 'Isian RECORDING_S3_* belum lengkap.' })
    return s3RecordingStore(settings.recordingS3)
  }
  if (!settings.recordingDir) throw new AppError('INTERNAL', { message: 'Folder rekaman belum diatur. Isi RECORDING_DIR di .env.' })
  return diskRecordingStore(settings.recordingDir)
}
