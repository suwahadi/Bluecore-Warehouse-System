import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import type { S3ClientConfig } from '@aws-sdk/client-s3'
import type { S3Settings } from '@/server/config'
import { objectUrl, recordingMediaOrigin } from '@/server/storage/media-origin'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { fakeS3 } from '../support/fake-s3'

const KEY = 'CNTG/2026-12/r1.webm'
const TEN = Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

const SETTINGS: S3Settings = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'direct' }

test('simpan, ukuran, baca sebagian, dan hapus lewat API S3', async () => {
  const fake = fakeS3()
  const store = s3RecordingStore(SETTINGS, { requestHandler: fake.handler })
  await store.put(KEY, Readable.from([TEN]), TEN.byteLength)
  assert.deepEqual([...(fake.objects.get(`bucket/rekaman/${KEY}`) ?? [])], [...TEN])
  assert.equal(await store.size(KEY), 10)
  assert.deepEqual([...(await buffer((await store.open(KEY, { start: 2, end: 4 }))!))], [2, 3, 4])
  assert.deepEqual([...(await buffer((await store.open(KEY))!))], [...TEN])
  await store.remove(KEY)
  assert.equal(fake.objects.has(`bucket/rekaman/${KEY}`), false)
  assert.equal(await store.size(KEY), null)
  assert.deepEqual(fake.requests, [`PUT /bucket/rekaman/${KEY}`, `HEAD /bucket/rekaman/${KEY}`, `GET /bucket/rekaman/${KEY}`, `GET /bucket/rekaman/${KEY}`, `DELETE /bucket/rekaman/${KEY}`, `HEAD /bucket/rekaman/${KEY}`])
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
  assert.equal(fake.objects.has(`bucket/rekaman/${KEY}`), false)
})

test('objek yang tidak ada dibaca sebagai null', async () => {
  const store = s3RecordingStore(SETTINGS, { requestHandler: fakeS3().handler })
  assert.equal(await store.open(KEY), null)
  assert.equal(await store.size(KEY), null)
})

test('tautan putar ditandatangani dan berlaku 15 menit', async () => {
  const store = s3RecordingStore(SETTINGS, { requestHandler: fakeS3().handler })
  const play = await store.playUrl('r1', KEY, new Date('2026-12-07T03:00:00.000Z'))
  assert.ok(play.url.startsWith(`https://s3.example.test/bucket/rekaman/${KEY}?`), play.url)
  assert.match(play.url, /X-Amz-Expires=900/)
  assert.match(play.url, /X-Amz-Signature=[0-9a-f]{64}/)
  assert.equal(play.expiresAt, '2026-12-07T03:15:00.000Z')
})

test('origin media mengikuti gaya alamat bucket', () => {
  assert.equal(recordingMediaOrigin({ endpoint: 'https://s3.example.test', bucket: 'bucket', forcePathStyle: true }), 'https://s3.example.test')
  assert.equal(recordingMediaOrigin({ endpoint: 'https://s3.example.test', bucket: 'bucket', forcePathStyle: false }), 'https://bucket.s3.example.test')
})

test('objek video disimpan di bawah awalan rekaman/', async () => {
  const fake = fakeS3()
  const store = s3RecordingStore(SETTINGS, { requestHandler: fake.handler })
  await store.put(KEY, Readable.from([TEN]), TEN.byteLength)
  assert.deepEqual([...(fake.objects.get(`bucket/rekaman/${KEY}`) ?? [])], [...TEN])
  assert.equal(fake.objects.has(`bucket/${KEY}`), false)
  assert.equal(await store.size(KEY), 10)
})

test('mode app memutar lewat aplikasi, mode direct lewat tautan bertanda tangan', async () => {
  const now = new Date('2026-12-07T03:00:00.000Z')
  const app = await s3RecordingStore({ ...SETTINGS, playback: 'app' }).playUrl('r1', KEY, now)
  assert.equal(app.url, '/api/v1/recordings/r1/file')
  const direct = await s3RecordingStore({ ...SETTINGS, playback: 'direct' }).playUrl('r1', KEY, now)
  assert.match(direct.url, /^https:\/\/s3\.example\.test\/bucket\/rekaman\/CNTG\/2026-12\/r1\.webm\?.*X-Amz-Signature=/)
  assert.equal(app.expiresAt, direct.expiresAt)
})

const refused = { handle: async () => { throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3900'), { code: 'ECONNREFUSED' }) }, updateHttpClientConfig: () => undefined, httpHandlerConfigs: () => ({}) } as unknown as NonNullable<S3ClientConfig['requestHandler']>

test('S3 yang tidak bisa dijangkau menjadi galat, bukan objek hilang', async () => {
  const store = s3RecordingStore(SETTINGS, { requestHandler: refused })
  await assert.rejects(store.size(KEY), /ECONNREFUSED/)
  await assert.rejects(store.open(KEY, { start: 0, end: 1 }), /ECONNREFUSED/)
})

test('URL objek tanpa tanda tangan mengikuti gaya alamat', () => {
  assert.equal(objectUrl({ endpoint: 'https://s3.example.test', bucket: 'bucket', forcePathStyle: true }, 'rekaman/_periksa/a b.webm'), 'https://s3.example.test/bucket/rekaman/_periksa/a%20b.webm')
  assert.equal(objectUrl({ endpoint: 'https://s3.example.test', bucket: 'bucket', forcePathStyle: false }, 'rekaman/_periksa/a b.webm'), 'https://bucket.s3.example.test/rekaman/_periksa/a%20b.webm')
})

test('Content-Type objek dan tautan putar langsung mengikuti ekstensi kunci', async () => {
  const types: string[] = []
  const fake = fakeS3({ onPut: headers => types.push(headers['content-type'] ?? '') })
  const store = s3RecordingStore(SETTINGS, { requestHandler: fake.handler })
  await store.put('CNTG/2026-12/r1.mp4', Readable.from([TEN]), TEN.byteLength)
  await store.put(KEY, Readable.from([TEN]), TEN.byteLength)
  assert.deepEqual(types, ['video/mp4', 'video/webm'])
  const direct = await store.playUrl('r1', 'CNTG/2026-12/r1.mp4', new Date('2026-12-07T03:00:00.000Z'))
  assert.match(direct.url, /response-content-type=video%2Fmp4/)
})
