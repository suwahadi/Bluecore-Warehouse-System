import { recordingPath, type RecordingContainer, type RecordingName } from '@/domain/packing/recording'
import type { QueuedUpload, UploadQueueStore } from './upload-queue'

export type DirectoryLike = {
  getDirectoryHandle(name: string, options: { create: boolean }): Promise<DirectoryLike>
  getFileHandle(name: string, options: { create: boolean }): Promise<{ getFile(): Promise<File>; createWritable(): Promise<{ write(data: Blob | string): Promise<void>; close(): Promise<void> }> }>
}

export type RecordingFolder = { handle: FileSystemDirectoryHandle; device: { id: string; name: string } }

const DATABASE = 'bluecore-packing'
const VERSION = 2
const FOLDER_STORE = 'folder'
const UPLOAD_STORE = 'uploads'
const KEY = 'current'

const openStore = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(FOLDER_STORE)) database.createObjectStore(FOLDER_STORE)
      if (!database.objectStoreNames.contains(UPLOAD_STORE)) database.createObjectStore(UPLOAD_STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const inStore = async <T>(name: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const database = await openStore()
  return new Promise((resolve, reject) => {
    const request = work(database.transaction(name, mode).objectStore(name))
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export const uploadQueue: UploadQueueStore = {
  list: () => inStore<QueuedUpload[]>(UPLOAD_STORE, 'readonly', store => store.getAll()),
  put: async item => {
    await inStore(UPLOAD_STORE, 'readwrite', store => store.put(item))
  },
  remove: async id => {
    await inStore(UPLOAD_STORE, 'readwrite', store => store.delete(id))
  },
}

export const folderSupported = (): boolean => typeof window !== 'undefined' && 'showDirectoryPicker' in window

export const loadFolder = async (): Promise<RecordingFolder | null> => (await inStore<RecordingFolder | undefined>(FOLDER_STORE, 'readonly', store => store.get(KEY))) ?? null

export const chooseFolder = async (deviceName: string): Promise<RecordingFolder> => {
  const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
  const previous = await loadFolder()
  const folder: RecordingFolder = { handle, device: { id: previous?.device.id ?? crypto.randomUUID(), name: deviceName.trim() } }
  await inStore(FOLDER_STORE, 'readwrite', store => store.put(folder, KEY))
  return folder
}

export const folderReady = async (folder: RecordingFolder, ask: boolean): Promise<boolean> => {
  if ((await folder.handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true
  return ask && (await folder.handle.requestPermission({ mode: 'readwrite' })) === 'granted'
}

export const hashBlob = async (blob: Blob): Promise<string> =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(byte => byte.toString(16).padStart(2, '0')).join('')

const notFound = (error: unknown): boolean => error instanceof DOMException && error.name === 'NotFoundError'

export const readRecording = async (root: DirectoryLike, path: string): Promise<File | null> => {
  const parts = path.split('/')
  const fileName = parts.pop() ?? path
  try {
    let directory = root
    for (const part of parts) directory = await directory.getDirectoryHandle(part, { create: false })
    return await (await directory.getFileHandle(fileName, { create: false })).getFile()
  } catch (error) {
    if (notFound(error)) return null
    throw error
  }
}

export const freeRecordingPath = async (root: DirectoryLike, name: RecordingName, startedAt: Date, container: RecordingContainer): Promise<string> => {
  for (let copy = 1; ; copy += 1) {
    const path = recordingPath(name, startedAt, container, copy)
    if (!(await readRecording(root, path))) return path
  }
}

export const writeRecording = async (root: DirectoryLike, path: string, video: Blob, sidecar: Record<string, unknown>): Promise<void> => {
  const parts = path.split('/')
  const fileName = parts.pop() ?? path
  let directory = root
  for (const part of parts) directory = await directory.getDirectoryHandle(part, { create: true })
  const write = async (name: string, data: Blob | string) => {
    const writable = await (await directory.getFileHandle(name, { create: true })).createWritable()
    await writable.write(data)
    await writable.close()
  }
  await write(fileName, video)
  await write(fileName.replace(/\.(webm|mp4)$/, '.json'), JSON.stringify(sidecar, null, 2))
}
