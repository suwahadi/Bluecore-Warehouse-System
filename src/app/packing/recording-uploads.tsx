'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RecordingData } from '@/domain/packing/recording'
import { apiGet, apiPutFile, errorMessageOf } from '@/lib/api-client'
import { folderReady, folderSupported, loadFolder, readRecording, uploadQueue, type RecordingFolder } from './folder'
import { inFlight, processQueue, recentVideos, runExclusive, shouldQueue, type QueuedUpload } from './upload-queue'

const INTERVAL_MS = 60_000
const UNREADABLE = 'Folder rekaman belum bisa dibaca. Izinkan folder rekaman.'
const QUEUE_BROKEN = 'Antrean unggahan tidak bisa disimpan di browser ini.'
const NO_FOLDER = 'Folder rekaman belum diatur.'

type PendingRecording = { id: string; path: string; bytes: number }

type RecordingUploads = {
  pending: number
  lastError: string | null
  enqueue: (recording: RecordingData, blob: Blob) => void
  uploadOld: () => Promise<string>
  resume: () => void
}

const queued = (item: PendingRecording): QueuedUpload => ({ id: item.id, path: item.path, bytes: item.bytes, queuedAt: new Date().toISOString() })

const readyFolder = async (): Promise<RecordingFolder | null> => {
  if (!folderSupported()) return null
  const folder = await loadFolder()
  return folder && (await folderReady(folder, false)) ? folder : null
}

const RecordingUploadContext = createContext<RecordingUploads | null>(null)

export function RecordingUploadProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [pending, setPending] = useState(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const cache = useRef(recentVideos())
  const sending = useRef(inFlight())
  const running = useRef<Promise<void> | null>(null)
  const again = useRef(false)

  const runOnce = useCallback(async () => {
    let folder: RecordingFolder | null = null
    try {
      folder = await readyFolder()
      if (!folder) return setPending((await uploadQueue.list()).length)
      const handle = folder.handle
      const ran = await runExclusive(navigator.locks, async () => {
        const result = await processQueue(uploadQueue, {
          read: path => readRecording(handle, path),
          send: (id, file) => sending.current.track(() => apiPutFile(`/api/v1/recordings/${id}/file`, file)),
          cached: id => cache.current.get(id),
        })
        cache.current.retain(new Set((await uploadQueue.list()).map(item => item.id)))
        setPending(result.pending)
        setLastError(result.lastError)
      })
      if (!ran) setPending((await uploadQueue.list()).length)
    } catch {
      setLastError(folder ? UNREADABLE : QUEUE_BROKEN)
    }
  }, [])

  const process = useCallback((): Promise<void> => {
    if (!enabled) return Promise.resolve()
    if (running.current) {
      again.current = true
      return running.current
    }
    running.current = (async () => {
      do {
        again.current = false
        await runOnce()
      } while (again.current)
    })().finally(() => {
      running.current = null
    })
    return running.current
  }, [enabled, runOnce])

  useEffect(() => {
    if (!enabled) return
    void process()
    const timer = setInterval(() => void process(), INTERVAL_MS)
    return () => clearInterval(timer)
  }, [enabled, process])

  useEffect(() => {
    if (!enabled) return
    const warnWhileSending = (event: BeforeUnloadEvent) => {
      if (sending.current.active()) event.preventDefault()
    }
    window.addEventListener('beforeunload', warnWhileSending)
    return () => window.removeEventListener('beforeunload', warnWhileSending)
  }, [enabled])

  const enqueue = useCallback(
    (recording: RecordingData, blob: Blob) => {
      if (!shouldQueue(recording.bytes)) return
      cache.current.keep(recording.id, blob)
      void uploadQueue
        .put(queued(recording))
        .then(process)
        .catch(() => setLastError(QUEUE_BROKEN))
    },
    [process],
  )

  const uploadOld = useCallback(async (): Promise<string> => {
    const folder = await readyFolder().catch(() => null)
    if (!folder) return NO_FOLDER
    const result = await apiGet('/api/v1/recordings/pending')
    if (!result.ok) return errorMessageOf(result)
    const waiting = new Set((await uploadQueue.list()).map(item => item.id))
    let found = 0
    let missing = 0
    try {
      for (const item of result.data.items as PendingRecording[]) {
        if (!waiting.has(item.id)) {
          if (!(await readRecording(folder.handle, item.path))) {
            missing += 1
            continue
          }
          await uploadQueue.put(queued(item))
        }
        found += 1
      }
    } catch {
      return UNREADABLE
    }
    void process()
    return `${found} rekaman masuk antrean unggah, ${missing} tidak ada di folder ini.`
  }, [process])

  const resume = useCallback(() => void process(), [process])

  const uploads = useMemo(() => ({ pending, lastError, enqueue, uploadOld, resume }), [pending, lastError, enqueue, uploadOld, resume])

  return <RecordingUploadContext.Provider value={uploads}>{children}</RecordingUploadContext.Provider>
}

export const useRecordingUploads = (): RecordingUploads => {
  const uploads = useContext(RecordingUploadContext)
  if (!uploads) throw new Error('RecordingUploadProvider belum dipasang di layout.')
  return uploads
}
