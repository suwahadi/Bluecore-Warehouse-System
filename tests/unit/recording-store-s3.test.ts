import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import type { S3Settings } from '@/server/config'
import { recordingMediaOrigin } from '@/server/storage/media-origin'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { fakeS3 } from '../support/fake-s3'

const KEY = 'CNTG/2026-12/r1.webm'
const TEN = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

const SETTINGS: S3Settings = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'direct' }

test('simpan, ukuran, baca sebagian, dan hapus lewat API S3', async () => {
  const fake = fakeS3()
  const store = s3RecordingStore(SETTINGS, { requestHandler: fake.handler })
  await store.put(KEY, Readable.from([TEN]), TEN.byteLength)
  assert.deepEqual([...(fake.objects.get(`bucket/${KEY}`) ?? [])], [...TEN])
  assert.equal(await store.size(KEY), 10)
  assert.deepEqual([...(await buffer((await store.open(KEY, { start: 2, end: 4 }))!))], [2, 3, 4])
  assert.deepEqual([...(await buffer((await store.open(KEY))!))], [...TEN])
  await store.remove(KEY)
  assert.equal(fake.objects.has(`bucket/${KEY}`), false)
  assert.equal(await store.size(KEY), null)
  assert.deepEqual(fake.requests, [`PUT /bucket/${KEY}`, `HEAD /bucket/${KEY}`, `GET /bucket/${KEY}`, `GET /bucket/${KEY}`, `DELETE /bucket/${KEY}`, `HEAD /bucket/${KEY}`])
})

test('isi yang putus di tengah membatalkan permintaan S3 tanpa menyimpan objek', async () => {
  const fake = fakeS3()
  const store = s3RecordingStore(SETTINGS, { requestHandler: fake.handler })
  const body = new Readable({ read: () => undefined })
  const put = store.put(KEY, body, TEN.byteLength)
  body.push(TEN.subarray(0, 4))
  setImmediate(() => body.destroy(new Error('Koneksi kios putus.')))
  const outcome = await Promise.race([
    put.then(
      () => 'tersimpan',
      () => 'dibatalkan',
    ),
    new Promise(resolve => setTimeout(resolve, 2000, 'menggantung')),
  ])
  assert.equal(outcome, 'dibatalkan')
  assert.equal(fake.objects.has(`bucket/${KEY}`), false)
})

test('objek yang tidak ada dibaca sebagai null', async () => {
  const store = s3RecordingStore(SETTINGS, { requestHandler: fakeS3().handler })
  assert.equal(await store.open(KEY), null)
  assert.equal(await store.size(KEY), null)
})

test('tautan putar ditandatangani dan berlaku 15 menit', async () => {
  const store = s3RecordingStore(SETTINGS, { requestHandler: fakeS3().handler })
  const play = await store.playUrl('r1', KEY, new Date('2026-12-07T03:00:00.000Z'))
  assert.ok(play.url.startsWith(`https://s3.example.test/bucket/${KEY}?`), play.url)
  assert.match(play.url, /X-Amz-Expires=900/)
  assert.match(play.url, /X-Amz-Signature=[0-9a-f]{64}/)
  assert.equal(play.expiresAt, '2026-12-07T03:15:00.000Z')
})

test('origin media mengikuti gaya alamat bucket', () => {
  assert.equal(recordingMediaOrigin({ endpoint: 'https://s3.example.test', bucket: 'bucket', forcePathStyle: true }), 'https://s3.example.test')
  assert.equal(recordingMediaOrigin({ endpoint: 'https://s3.example.test', bucket: 'bucket', forcePathStyle: false }), 'https://bucket.s3.example.test')
})
