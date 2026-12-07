'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { RecordingData } from '@/domain/packing/recording'
import { apiGet, apiPutFile, errorMessageOf } from '@/lib/api-client'
import { readRecording, uploadQueue, type RecordingFolder } from './folder'
import { processQueue, shouldQueue, type QueuedUpload } from './upload-queue'

const INTERVAL_MS = 60_000
const UNREADABLE = 'Folder rekaman belum bisa dibaca. Izinkan folder rekaman.'
const QUEUE_BROKEN = 'Antrean unggahan tidak bisa disimpan di browser ini.'

type PendingRecording = { id: string; path: string; bytes: number }

const queued = (item: PendingRecording): QueuedUpload => ({ id: item.id, path: item.path, bytes: item.bytes, queuedAt: new Date().toISOString() })

export const useRecordingUploads = (folder: RecordingFolder | null) => {
  const [pending, setPending] = useState(0)
  const [lastError, setLastError] = useState<string | null>(null)
  const cache = useRef(new Map<string, Blob>())
  const running = useRef<Promise<void> | null>(null)
  const again = useRef(false)

  const runOnce = useCallback(async () => {
    try {
      if (!folder) return setPending((await uploadQueue.list()).length)
      const result = await processQueue(uploadQueue, {
        read: path => readRecording(folder.handle, path),
        send: (id, file) => apiPutFile(`/api/v1/recordings/${id}/file`, file),
        cached: id => cache.current.get(id),
      })
      const left = new Set((await uploadQueue.list()).map(item => item.id))
      for (const id of cache.current.keys()) if (!left.has(id)) cache.current.delete(id)
      setPending(result.pending)
      setLastError(result.lastError)
    } catch {
      setLastError(folder ? UNREADABLE : QUEUE_BROKEN)
    }
  }, [folder])

  const process = useCallback((): Promise<void> => {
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
  }, [runOnce])

  useEffect(() => {
    void process()
    const timer = setInterval(() => void process(), INTERVAL_MS)
    return () => clearInterval(timer)
  }, [process])

  const enqueue = useCallback(
    (recording: RecordingData, blob: Blob) => {
      if (!shouldQueue(recording.bytes)) return
      cache.current.set(recording.id, blob)
      void uploadQueue
        .put(queued(recording))
        .then(process)
        .catch(() => setLastError(QUEUE_BROKEN))
    },
    [process],
  )

  const uploadOld = useCallback(async (): Promise<string> => {
    if (!folder) return 'Folder rekaman belum diatur.'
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
  }, [folder, process])

  return { pending, lastError, enqueue, uploadOld }
}
