import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createTcpServer, type AddressInfo, type Server } from 'node:net'
import type { S3Settings } from '@/server/config'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { prefixedKey, s3RequestOptions, STORAGE_PREFIX } from '@/server/storage/s3-client'

test('kunci diberi awalan sesuai jenis file', () => {
  assert.equal(prefixedKey(STORAGE_PREFIX.recordings, 'CNTG/2026-12/r1.webm'), 'rekaman/CNTG/2026-12/r1.webm')
  assert.equal(prefixedKey(STORAGE_PREFIX.evidence, 'CNTG/2026-12/f1.pdf'), 'surat-jalan/CNTG/2026-12/f1.pdf')
})

test('kunci yang keluar dari awalan ditolak', () => {
  for (const bad of ['', '/CNTG/a.webm', '../surat-jalan/a.pdf', 'CNTG/../../a.webm', 'CNTG\\a.webm', 'CNTG//a.webm'])
    assert.throws(() => prefixedKey(STORAGE_PREFIX.recordings, bad), { message: 'Kunci file tidak valid.' })
})

const settingsAt = (server: Server): S3Settings => ({ endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'app' })

test('S3 yang menerima koneksi lalu diam ditolak karena batas waktu jeda', { timeout: 15_000 }, async () => {
  const silent = createTcpServer(() => undefined)
  silent.listen(0, '127.0.0.1')
  await once(silent, 'listening')
  try {
    const store = s3RecordingStore(settingsAt(silent), { requestHandler: s3RequestOptions({ connectionTimeout: 1_000, socketTimeout: 200 }) })
    await assert.rejects(store.size('CNTG/2026-12/r1.webm'), { name: 'TimeoutError' })
  } finally {
    silent.close()
  }
})

test('klien S3 yang dibuat per permintaan memakai kumpulan koneksi bersama', { timeout: 15_000 }, async () => {
  let connections = 0
  const server = createHttpServer((_request, response) => {
    response.writeHead(200, { 'content-length': '10', 'content-type': 'video/webm' })
    response.end()
  })
  server.on('connection', () => {
    connections += 1
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    for (let request = 0; request < 5; request += 1) assert.equal(await s3RecordingStore(settingsAt(server)).size('CNTG/2026-12/r1.webm'), 10)
    assert.equal(connections, 1)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
