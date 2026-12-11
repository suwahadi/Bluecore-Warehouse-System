import { RECORDING_MAX_BYTES } from '@/domain/recordings/rules'
import type { Permission } from '@/domain/permissions'
import { errorMessageOf, type ApiResult } from '@/lib/api-client'

export type QueuedUpload = { id: string; path: string; bytes: number; queuedAt: string }

export type UploadQueueStore = { list(): Promise<QueuedUpload[]>; put(item: QueuedUpload): Promise<void>; remove(id: string): Promise<void> }

export type UploadDeps = { read(path: string): Promise<Blob | null>; send(id: string, file: Blob): Promise<ApiResult>; cached(id: string): Blob | undefined }

export const MISSING_FILE = 'File rekaman tidak ada di folder ini.'

const RETRY_STATUSES = new Set([0, 401, 408, 429])

export const uploadOutcome = (status: number): 'done' | 'retry' | 'drop' => {
  if (status >= 200 && status < 300) return 'done'
  return RETRY_STATUSES.has(status) || status >= 500 ? 'retry' : 'drop'
}

export const shouldQueue = (bytes: number): boolean => bytes <= RECORDING_MAX_BYTES

export const processQueue = async (store: UploadQueueStore, deps: UploadDeps): Promise<{ pending: number; lastError: string | null }> => {
  const items = (await store.list()).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt) || a.id.localeCompare(b.id))
  let lastError: string | null = null
  for (const [index, item] of items.entries()) {
    const file = deps.cached(item.id) ?? (await deps.read(item.path))
    if (!file) {
      await store.remove(item.id)
      lastError = MISSING_FILE
      continue
    }
    const result = await deps.send(item.id, file)
    const outcome = uploadOutcome(result.status)
    if (outcome === 'retry') return { pending: items.length - index, lastError: errorMessageOf(result) }
    await store.remove(item.id)
    if (outcome === 'drop') lastError = errorMessageOf(result)
  }
  return { pending: 0, lastError }
}

export const RECENT_VIDEO_LIMIT = 2

export const recentVideos = (limit = RECENT_VIDEO_LIMIT) => {
  const blobs = new Map<string, Blob>()
  return {
    keep(id: string, blob: Blob): void {
      blobs.delete(id)
      blobs.set(id, blob)
      for (const oldest of blobs.keys()) {
        if (blobs.size <= limit) break
        blobs.delete(oldest)
      }
    },
    get: (id: string): Blob | undefined => blobs.get(id),
    retain(ids: Set<string>): void {
      for (const id of blobs.keys()) if (!ids.has(id)) blobs.delete(id)
    },
  }
}

export const uploadStatusText = (pending: number, lastError: string | null): string | null => {
  if (pending === 0) return lastError ? `Unggahan rekaman: ${lastError}` : null
  return `Unggahan rekaman: ${pending} tertunda${lastError ? `. ${lastError}` : ''}`
}

export type UploadSession = { producer: { id: string } | null; permissions: readonly Permission[]; mustChangePassword: boolean }

export const canQueueUploads = (session: UploadSession | null): boolean => Boolean(session && !session.mustChangePassword && session.producer && session.permissions.includes('floor.packing'))

export const UPLOAD_LOCK = 'bluecore-recording-upload'

export type LockManagerLike = { request(name: string, options: { ifAvailable: true }, callback: (lock: object | null) => Promise<void>): Promise<void> }

export const runExclusive = async (locks: LockManagerLike | undefined, work: () => Promise<void>): Promise<boolean> => {
  if (!locks) {
    await work()
    return true
  }
  let ran = false
  await locks.request(UPLOAD_LOCK, { ifAvailable: true }, async lock => {
    if (!lock) return
    ran = true
    await work()
  })
  return ran
}

export const inFlight = () => {
  let count = 0
  return {
    track: async <T>(work: () => Promise<T>): Promise<T> => {
      count += 1
      try {
        return await work()
      } finally {
        count -= 1
      }
    },
    active: (): boolean => count > 0,
  }
}
