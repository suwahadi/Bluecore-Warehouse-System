import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { S3Settings } from '@/server/config'
import { checkStorage, formatCheckReport, storageHint } from '@/server/storage/storage-check'
import { fakeS3 } from '../support/fake-s3'

const SETTINGS: S3Settings = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci-akses', secretAccessKey: 'rahasia-sekali', forcePathStyle: true, playback: 'app' }

const errorXml = (code: string): string => `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>uji</Message></Error>`

const objectOf = (fake: ReturnType<typeof fakeS3>, url: string): Uint8Array | undefined => fake.objects.get(decodeURIComponent(new URL(url).pathname.slice(1)))

const fetchWith = (fake: ReturnType<typeof fakeS3>, answer: (signed: boolean, stored: Uint8Array | undefined) => Response): typeof fetch =>
  (async (input: string | URL | Request) => {
    const url = String(input)
    return answer(url.includes('X-Amz-Signature='), objectOf(fake, url))
  }) as typeof fetch

const signedOnly = (fake: ReturnType<typeof fakeS3>) => fetchWith(fake, (signed, stored) => (signed && stored ? new Response(new Uint8Array(stored), { status: 200 }) : new Response(errorXml('AccessDenied'), { status: 403 })))

const anyone = (fake: ReturnType<typeof fakeS3>) => fetchWith(fake, (_signed, stored) => (stored ? new Response(new Uint8Array(stored), { status: 200 }) : new Response(errorXml('NoSuchKey'), { status: 404 })))

const signatureMismatch = (fake: ReturnType<typeof fakeS3>) => fetchWith(fake, signed => new Response(errorXml(signed ? 'SignatureDoesNotMatch' : 'AccessDenied'), { status: 403 }))

const leftovers = (fake: ReturnType<typeof fakeS3>): string[] => [...fake.objects.keys()].filter(key => key.includes('_periksa/'))

test('penyedia yang cocok lulus tujuh langkah dan objek uji dibersihkan', async () => {
  const fake = fakeS3()
  const report = await checkStorage(SETTINGS, { fullSize: false, requestHandler: fake.handler, fetch: signedOnly(fake), sampleBytes: 64 })
  assert.equal(report.ok, true, formatCheckReport(report))
  assert.deepEqual(report.steps.map(step => step.name), ['simpan', 'ukuran', 'baca sebagian', 'baca utuh', 'tautan bertanda tangan', 'bucket privat', 'hapus'])
  assert.ok(fake.requests.some(request => request.startsWith('PUT /bucket/rekaman/_periksa/')))
  assert.deepEqual(leftovers(fake), [])
})

test('bucket yang bisa dibaca publik gagal di langkah bucket privat', async () => {
  const fake = fakeS3()
  const report = await checkStorage(SETTINGS, { fullSize: false, requestHandler: fake.handler, fetch: anyone(fake), sampleBytes: 64 })
  assert.equal(report.ok, false)
  assert.equal(report.steps.find(step => step.name === 'bucket privat')?.detail, 'Bucket bisa dibaca publik. Jadikan bucket privat.')
  assert.deepEqual(leftovers(fake), [])
})

test('tanda tangan ditolak memberi petunjuk region dan gaya alamat, objek uji tetap dihapus', async () => {
  const fake = fakeS3()
  const report = await checkStorage(SETTINGS, { fullSize: false, requestHandler: fake.handler, fetch: signatureMismatch(fake), sampleBytes: 64 })
  const signed = report.steps.find(step => step.name === 'tautan bertanda tangan')
  assert.equal(signed?.ok, false)
  assert.match(signed?.detail ?? '', /S3_REGION.*S3_FORCE_PATH_STYLE/)
  assert.equal(report.steps.find(step => step.name === 'hapus')?.ok, true)
  assert.deepEqual(leftovers(fake), [])
})

test('ukuran penuh hanya diperiksa bila diminta', async () => {
  const fake = fakeS3()
  const short = await checkStorage(SETTINGS, { fullSize: false, requestHandler: fake.handler, fetch: signedOnly(fake), sampleBytes: 64 })
  assert.equal(short.steps.some(step => step.name === 'ukuran penuh'), false)
  const full = await checkStorage(SETTINGS, { fullSize: true, requestHandler: fake.handler, fetch: signedOnly(fake), sampleBytes: 64, fullBytes: 1000 })
  assert.equal(full.steps.find(step => step.name === 'ukuran penuh')?.ok, true)
  assert.deepEqual(leftovers(fake), [])
})

test('S3 yang tidak bisa dihubungi gagal sejak simpan dengan petunjuk endpoint', async () => {
  const refused = { handle: async () => { throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3900'), { code: 'ECONNREFUSED' }) }, updateHttpClientConfig: () => undefined, httpHandlerConfigs: () => ({}) } as unknown as NonNullable<Parameters<typeof checkStorage>[1]['requestHandler']>
  const report = await checkStorage(SETTINGS, { fullSize: false, requestHandler: refused, fetch: signedOnly(fakeS3()), sampleBytes: 64 })
  assert.equal(report.ok, false)
  const save = report.steps.find(step => step.name === 'simpan')
  assert.equal(save?.ok, false)
  assert.match(save?.detail ?? '', /S3_ENDPOINT/)
})

test('petunjuk galat umum', () => {
  assert.match(storageHint('SignatureDoesNotMatch', 403), /S3_REGION.*S3_FORCE_PATH_STYLE/)
  assert.match(storageHint('SignatureDoesNotMatch', 403), /S3_SECRET_ACCESS_KEY/)
  assert.match(storageHint('PermanentRedirect', 301), /region/)
  assert.match(storageHint(undefined, 301), /region/)
  assert.match(storageHint('AccessDenied', 403), /hak kunci/)
  assert.match(storageHint('AccessDenied', 403), /s3:ListBucket/)
  assert.match(storageHint('Unknown', 403), /hak kunci.*s3:ListBucket/)
  assert.match(storageHint('NoSuchBucket', 404), /S3_BUCKET/)
  assert.match(storageHint('ECONNREFUSED', undefined), /S3_ENDPOINT/)
})

test('laporan tidak pernah memuat kunci rahasia', async () => {
  const fake = fakeS3()
  const report = await checkStorage(SETTINGS, { fullSize: false, requestHandler: fake.handler, fetch: signatureMismatch(fake), sampleBytes: 64 })
  const text = formatCheckReport(report)
  assert.equal(text.includes(SETTINGS.secretAccessKey), false)
  assert.match(text, /^GAGAL {2}tautan bertanda tangan {2}/m)
  assert.match(text, /Penyedia belum cocok\.$/)
})

test('tautan yang kehabisan waktu memberi petunjuk endpoint, bukan angka', async () => {
  const fake = fakeS3()
  const timedOut = (async () => {
    throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
  }) as typeof fetch
  const report = await checkStorage(SETTINGS, { fullSize: false, requestHandler: fake.handler, fetch: timedOut, sampleBytes: 64 })
  const signed = report.steps.find(step => step.name === 'tautan bertanda tangan')
  assert.equal(signed?.ok, false)
  assert.match(signed?.detail ?? '', /^TimeoutError\. .*S3_ENDPOINT/)
  assert.deepEqual(leftovers(fake), [])
})
