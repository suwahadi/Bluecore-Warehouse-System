import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { diskRecordingStore } from '@/server/storage/recordings'

const KEY = 'CNTG/2026-11/r1.webm'
const TEN = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

const tempRoot = async (): Promise<string> => mkdtemp(path.join(os.tmpdir(), 'rekaman-uji-'))

const listAll = async (root: string): Promise<string[]> => (await readdir(root, { recursive: true })).map(entry => entry.toString())

const broken = (): Readable =>
  new Readable({
    read() {
      this.push(Buffer.from([1, 2, 3]))
      this.destroy(new Error('jaringan putus'))
    },
  })

test('simpan lalu baca utuh dan sebagian', async () => {
  const root = await tempRoot()
  const store = diskRecordingStore(root)
  await store.put(KEY, Readable.from([TEN]), TEN.byteLength)
  assert.equal(await store.size(KEY), 10)
  assert.deepEqual([...(await buffer((await store.open(KEY))!))], [...TEN])
  assert.deepEqual([...(await buffer((await store.open(KEY, { start: 2, end: 4 }))!))], [2, 3, 4])
  await rm(root, { recursive: true, force: true })
})

test('stream yang putus tidak meninggalkan file', async () => {
  const root = await tempRoot()
  const store = diskRecordingStore(root)
  await assert.rejects(store.put(KEY, broken(), 10), /jaringan putus/)
  assert.equal(await store.size(KEY), null)
  assert.deepEqual((await listAll(root)).filter(entry => entry.endsWith('.part')), [])
  await rm(root, { recursive: true, force: true })
})

test('dua simpan bersamaan ke kunci sama tidak saling gagal', async () => {
  const root = await tempRoot()
  const store = diskRecordingStore(root)
  for (let round = 0; round < 20; round++) await Promise.all(Array.from({ length: 4 }, () => store.put(KEY, Readable.from([TEN]), 10)))
  assert.equal(await store.size(KEY), 10)
  assert.deepEqual((await listAll(root)).filter(entry => entry.endsWith('.part')), [])
  await rm(root, { recursive: true, force: true })
})

test('kunci yang keluar folder ditolak', async () => {
  const root = await tempRoot()
  const store = diskRecordingStore(root)
  await assert.rejects(store.put('../x.webm', Readable.from([TEN]), 10))
  await assert.rejects(store.open('../x.webm'))
  await rm(root, { recursive: true, force: true })
})

test('hapus file yang tidak ada tidak galat, file yang tidak ada dibaca null', async () => {
  const root = await tempRoot()
  const store = diskRecordingStore(root)
  await store.remove(KEY)
  assert.equal(await store.open(KEY), null)
  assert.equal(await store.size(KEY), null)
  await rm(root, { recursive: true, force: true })
})

test('alamat putar folder menunjuk ke rute file aplikasi dan berlaku 15 menit', async () => {
  const store = diskRecordingStore(await tempRoot())
  assert.deepEqual(await store.playUrl('r1', KEY, new Date('2026-12-07T03:00:00.000Z')), { url: '/api/v1/recordings/r1/file', expiresAt: '2026-12-07T03:15:00.000Z' })
})
