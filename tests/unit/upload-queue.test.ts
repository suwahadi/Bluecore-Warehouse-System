import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RECORDING_MAX_BYTES } from '@/domain/recordings/rules'
import { MISSING_FILE, processQueue, shouldQueue, uploadOutcome, uploadStatusText, type QueuedUpload, type UploadQueueStore, recentVideos } from '@/app/packing/upload-queue'
import { NETWORK_ERROR, type ApiResult } from '@/lib/api-client'

const memoryQueue = (items: QueuedUpload[]): UploadQueueStore & { ids(): string[] } => {
  const stored = new Map(items.map(item => [item.id, item]))
  return {
    list: async () => [...stored.values()],
    put: async item => {
      stored.set(item.id, item)
    },
    remove: async id => {
      stored.delete(id)
    },
    ids: () => [...stored.keys()].sort(),
  }
}

const queued = (id: string, minute: number): QueuedUpload => ({ id, path: `2026-12-07/Packing_CNTG-26-0001-00${minute}_${id}.webm`, bytes: 4, queuedAt: `2026-12-07T03:0${minute}:00.000Z` })

const answer = (status: number, data: unknown = null): ApiResult => ({ ok: status >= 200 && status < 300, status, data })

test('hasil unggah: berhasil, diulang, atau dibuang', () => {
  const cases: Array<[number, 'done' | 'retry' | 'drop']> = [
    [200, 'done'],
    [0, 'retry'],
    [401, 'retry'],
    [408, 'retry'],
    [429, 'retry'],
    [500, 'retry'],
    [503, 'retry'],
    [400, 'drop'],
    [403, 'drop'],
    [404, 'drop'],
    [413, 'drop'],
  ]
  for (const [status, outcome] of cases) assert.equal(uploadOutcome(status), outcome, String(status))
})

test('antrean diproses berurutan dan berhenti saat server belum bisa dihubungi', async () => {
  const store = memoryQueue([queued('c', 3), queued('a', 1), queued('b', 2)])
  const sent: string[] = []
  const result = await processQueue(store, {
    read: async () => new Blob(['vide']),
    send: async id => {
      sent.push(id)
      return id === 'b' ? answer(0) : answer(200, { uploaded: true })
    },
    cached: () => undefined,
  })
  assert.deepEqual(sent, ['a', 'b'])
  assert.deepEqual(store.ids(), ['b', 'c'])
  assert.deepEqual(result, { pending: 2, lastError: NETWORK_ERROR })
})

test('file yang tidak ada dibuang dengan pesan jelas', async () => {
  const store = memoryQueue([queued('a', 1), queued('b', 2)])
  const result = await processQueue(store, {
    read: async path => (path.includes('_a.') ? null : new Blob(['vide'])),
    send: async () => answer(200, { uploaded: true }),
    cached: () => undefined,
  })
  assert.deepEqual(store.ids(), [])
  assert.deepEqual(result, { pending: 0, lastError: MISSING_FILE })
})

test('unggahan yang ditolak server dibuang dengan pesan server', async () => {
  const store = memoryQueue([queued('a', 1), queued('b', 2)])
  const result = await processQueue(store, {
    read: async () => new Blob(['vide']),
    send: async id => (id === 'a' ? answer(400, { error: { code: 'VALIDATION_FAILED', message: 'File rekaman tidak sama dengan catatan saat kardus ditutup.' } }) : answer(200, { uploaded: true })),
    cached: () => undefined,
  })
  assert.deepEqual(store.ids(), [])
  assert.deepEqual(result, { pending: 0, lastError: 'File rekaman tidak sama dengan catatan saat kardus ditutup.' })
})

test('video di memori dipakai lebih dulu daripada membaca folder', async () => {
  const store = memoryQueue([queued('a', 1)])
  const memory = new Blob(['memo'])
  const sentFiles: Blob[] = []
  const reads: string[] = []
  await processQueue(store, {
    read: async path => {
      reads.push(path)
      return new Blob(['disk'])
    },
    send: async (_id, file) => {
      sentFiles.push(file)
      return answer(200, { uploaded: true })
    },
    cached: id => (id === 'a' ? memory : undefined),
  })
  assert.deepEqual(reads, [])
  assert.equal(sentFiles[0], memory)
})

test('rekaman di atas 2 GB tidak masuk antrean', () => {
  assert.equal(shouldQueue(RECORDING_MAX_BYTES), true)
  assert.equal(shouldQueue(RECORDING_MAX_BYTES + 1), false)
})

test('baris status unggahan di kios', () => {
  assert.equal(uploadStatusText(0, null), null)
  assert.equal(uploadStatusText(3, null), 'Unggahan rekaman: 3 tertunda')
  assert.equal(uploadStatusText(2, NETWORK_ERROR), `Unggahan rekaman: 2 tertunda. ${NETWORK_ERROR}`)
  assert.equal(uploadStatusText(0, MISSING_FILE), `Unggahan rekaman: ${MISSING_FILE}`)
})

test('kios hanya menyimpan dua video terakhir di memori, sisanya dibaca ulang dari folder', () => {
  const videos = recentVideos()
  const [first, second, third] = ['r1', 'r2', 'r3'].map(id => new Blob([id]))
  videos.keep('r1', first!)
  videos.keep('r2', second!)
  videos.keep('r3', third!)
  assert.equal(videos.get('r1'), undefined)
  assert.equal(videos.get('r2'), second)
  assert.equal(videos.get('r3'), third)
  videos.retain(new Set(['r3']))
  assert.equal(videos.get('r2'), undefined)
  assert.equal(videos.get('r3'), third)
})
