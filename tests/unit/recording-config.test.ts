import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { parseConfig } from '@/server/config'

const BASE = { DATABASE_URL: 'mysql://app:rahasia@127.0.0.1:3306/bluecore_warehouse_test', APP_ORIGIN: 'http://localhost:3000' }

const S3 = {
  RECORDING_STORAGE: 's3',
  RECORDING_S3_ENDPOINT: 'https://s3.example.test',
  RECORDING_S3_REGION: 'auto',
  RECORDING_S3_BUCKET: 'rekaman',
  RECORDING_S3_ACCESS_KEY_ID: 'kunci',
  RECORDING_S3_SECRET_ACCESS_KEY: 'rahasia',
}

test('s3 tanpa isian lengkap ditolak dengan pesan jelas', () => {
  assert.throws(
    () => parseConfig({ ...BASE, ...S3, RECORDING_S3_BUCKET: '' }),
    { message: 'RECORDING_STORAGE=s3 butuh RECORDING_S3_ENDPOINT, RECORDING_S3_REGION, RECORDING_S3_BUCKET, RECORDING_S3_ACCESS_KEY_ID, dan RECORDING_S3_SECRET_ACCESS_KEY.' },
  )
})

test('s3 lengkap dibaca beserta gaya alamat path', () => {
  const config = parseConfig({ ...BASE, ...S3, RECORDING_S3_FORCE_PATH_STYLE: 'true' })
  assert.equal(config.recordingStorage, 's3')
  assert.deepEqual(config.recordingS3, { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'rekaman', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true })
})

test('bawaan disk dengan folder rekaman tes', () => {
  const config = parseConfig({ ...BASE, NODE_ENV: 'test' })
  assert.equal(config.recordingStorage, 'disk')
  assert.equal(config.recordingS3, null)
  assert.equal(path.basename(config.recordingDir ?? ''), 'rekaman-test')
  assert.equal(path.basename(parseConfig({ ...BASE, NODE_ENV: 'development' }).recordingDir ?? ''), 'rekaman')
  assert.equal(parseConfig({ ...BASE, NODE_ENV: 'production' }).recordingDir, null)
})

test('folder rekaman harus path absolut', () => {
  assert.throws(() => parseConfig({ ...BASE, RECORDING_DIR: 'rekaman' }), /RECORDING_DIR harus path absolut/)
})
