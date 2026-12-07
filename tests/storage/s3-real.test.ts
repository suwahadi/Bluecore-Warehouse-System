import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { parseS3Settings, type S3Settings } from '@/server/config'
import { s3EvidenceStore } from '@/server/storage/evidence-s3'
import { objectUrl } from '@/server/storage/media-origin'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { checkStorage, formatCheckReport } from '@/server/storage/storage-check'

const configuredSettings = (): S3Settings => {
  const settings = parseS3Settings(process.env)
  if (!settings) throw new Error('Isi .env.storage-test dengan S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY.')
  return settings
}

const settings = configuredSettings()

const run = randomUUID()

const bytes = Uint8Array.from({ length: 300_000 }, (_, index) => (index * 7) % 256)

const pdfBytes = new TextEncoder().encode('%PDF-1.7\n%uji penyimpanan sungguhan\n')

test('driver video di S3 sungguhan: simpan, ukuran, Range, putar langsung, privat, hapus', async () => {
  const key = `_uji/${run}.webm`
  const store = s3RecordingStore({ ...settings, playback: 'direct' })
  try {
    await store.put(key, Readable.from([bytes]), bytes.byteLength)
    assert.equal(await store.size(key), bytes.byteLength)
    const part = await store.open(key, { start: 2, end: 4 })
    assert.ok(part)
    assert.deepEqual([...(await buffer(part))], [...bytes.subarray(2, 5)])
    const tail = await store.open(key, { start: bytes.byteLength - 3, end: bytes.byteLength - 1 })
    assert.ok(tail)
    assert.deepEqual([...(await buffer(tail))], [...bytes.subarray(bytes.byteLength - 3)])
    const signed = await fetch((await store.playUrl('r', key, new Date())).url)
    assert.equal(signed.status, 200)
    assert.equal(signed.headers.get('content-type'), 'video/webm')
    assert.deepEqual(new Uint8Array(await signed.arrayBuffer()), bytes)
    const anonymous = await fetch(objectUrl(settings, `rekaman/${key}`))
    await anonymous.body?.cancel()
    assert.ok([401, 403].includes(anonymous.status), `GET tanpa tanda tangan dijawab ${anonymous.status}`)
    await store.remove(key)
    assert.equal(await store.size(key), null)
    assert.equal(await store.open(key), null)
  } finally {
    await store.remove(key)
  }
})

test('driver surat jalan di S3 sungguhan', async () => {
  const path = `_uji/${run}.pdf`
  const store = s3EvidenceStore(settings)
  try {
    await store.write(path, pdfBytes)
    assert.deepEqual(await store.read(path), pdfBytes)
    assert.equal(await store.size(path), pdfBytes.byteLength)
    await store.remove(path)
    assert.equal(await store.read(path), null)
    assert.equal(await store.size(path), null)
  } finally {
    await store.remove(path)
  }
})

test('pemeriksa lulus di S3 sungguhan', async () => {
  const report = await checkStorage(settings, { fullSize: false })
  assert.equal(report.ok, true, formatCheckReport(report))
})
