import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { S3Settings } from '@/server/config'
import { s3EvidenceStore } from '@/server/storage/evidence-s3'
import { fakeS3 } from '../support/fake-s3'

const SETTINGS: S3Settings = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'app' }

const PATH = 'CNTG/2026-12/f1.pdf'

test('simpan, ukuran, baca, dan hapus surat jalan di bawah surat-jalan/', async () => {
  const fake = fakeS3()
  const store = s3EvidenceStore(SETTINGS, { requestHandler: fake.handler })
  await store.write(PATH, new Uint8Array([1, 2, 3]))
  assert.deepEqual([...(fake.objects.get(`bucket/surat-jalan/${PATH}`) ?? [])], [1, 2, 3])
  assert.equal(await store.size(PATH), 3)
  assert.deepEqual([...((await store.read(PATH)) ?? [])], [1, 2, 3])
  await store.remove(PATH)
  assert.equal(await store.read(PATH), null)
  assert.equal(await store.size(PATH), null)
})

test('jenis isi mengikuti ekstensi file', async () => {
  const seen: string[] = []
  const fake = fakeS3({ onPut: headers => seen.push(headers['content-type'] ?? '') })
  const store = s3EvidenceStore(SETTINGS, { requestHandler: fake.handler })
  await store.write('CNTG/2026-12/a.pdf', new Uint8Array([1]))
  await store.write('CNTG/2026-12/b.jpg', new Uint8Array([1]))
  await store.write('CNTG/2026-12/c.png', new Uint8Array([1]))
  assert.deepEqual(seen, ['application/pdf', 'image/jpeg', 'image/png'])
})

test('path surat jalan yang keluar dari awalan ditolak', async () => {
  const fake = fakeS3()
  const store = s3EvidenceStore(SETTINGS, { requestHandler: fake.handler })
  await assert.rejects(store.write('../rekaman/a.pdf', new Uint8Array([1])), { message: 'Kunci file tidak valid.' })
  assert.deepEqual(fake.requests, [])
})

test('ekstensi yang bukan jenis surat jalan disimpan sebagai octet-stream', async () => {
  const seen: string[] = []
  const fake = fakeS3({ onPut: headers => seen.push(headers['content-type'] ?? '') })
  const store = s3EvidenceStore(SETTINGS, { requestHandler: fake.handler })
  await store.write('CNTG/2026-12/a.constructor', new Uint8Array([1]))
  await store.write('CNTG/2026-12/b.exe', new Uint8Array([1]))
  assert.deepEqual(seen, ['application/octet-stream', 'application/octet-stream'])
})
