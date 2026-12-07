import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { parseConfig } from '@/server/config'

const BASE = { DATABASE_URL: 'mysql://app:rahasia@127.0.0.1:3306/bluecore_warehouse_test', APP_ORIGIN: 'http://localhost:3000' }

const S3 = {
  STORAGE_DRIVER: 's3',
  S3_ENDPOINT: 'https://s3.example.test',
  S3_REGION: 'auto',
  S3_BUCKET: 'bluecore',
  S3_ACCESS_KEY_ID: 'kunci',
  S3_SECRET_ACCESS_KEY: 'rahasia',
}

test('s3 tanpa isian lengkap ditolak dengan pesan jelas', () => {
  assert.throws(() => parseConfig({ ...BASE, ...S3, S3_BUCKET: '' }), {
    message: 'STORAGE_DRIVER=s3 butuh S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY.',
  })
})

test('s3 lengkap dibaca dengan gaya alamat dan pemutaran bawaan lewat aplikasi', () => {
  const config = parseConfig({ ...BASE, ...S3, S3_FORCE_PATH_STYLE: 'true' })
  assert.equal(config.storageDriver, 's3')
  assert.deepEqual(config.s3, { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bluecore', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'app' })
  assert.equal(parseConfig({ ...BASE, ...S3, S3_PLAYBACK: 'direct' }).s3?.playback, 'direct')
})

test('env lama ditolak dengan nama penggantinya', () => {
  assert.throws(() => parseConfig({ ...BASE, RECORDING_STORAGE: 'disk' }), /RECORDING_STORAGE sudah diganti STORAGE_DRIVER/)
  assert.throws(() => parseConfig({ ...BASE, RECORDING_S3_BUCKET: 'x' }), /RECORDING_S3_BUCKET sudah diganti S3_BUCKET/)
})

test('direct dengan endpoint http ditolak bila aplikasi https', () => {
  assert.throws(() => parseConfig({ ...BASE, APP_ORIGIN: 'https://gudang.example.id', ...S3, S3_ENDPOINT: 'http://garage:3900', S3_PLAYBACK: 'direct' }), {
    message: 'S3_PLAYBACK=direct butuh S3_ENDPOINT https karena aplikasi memakai https. Pakai S3_PLAYBACK=app untuk S3 internal.',
  })
  assert.equal(parseConfig({ ...BASE, APP_ORIGIN: 'https://gudang.example.id', ...S3, S3_ENDPOINT: 'http://garage:3900' }).s3?.playback, 'app')
})

test('bawaan disk dengan folder rekaman tes', () => {
  const config = parseConfig({ ...BASE, NODE_ENV: 'test' })
  assert.equal(config.storageDriver, 'disk')
  assert.equal(config.s3, null)
  assert.equal(path.basename(config.recordingDir ?? ''), 'rekaman-test')
  assert.equal(path.basename(parseConfig({ ...BASE, NODE_ENV: 'development' }).recordingDir ?? ''), 'rekaman')
  assert.equal(parseConfig({ ...BASE, NODE_ENV: 'production' }).recordingDir, null)
})

test('folder rekaman harus path absolut', () => {
  assert.throws(() => parseConfig({ ...BASE, RECORDING_DIR: 'rekaman' }), /RECORDING_DIR harus path absolut/)
})

test('isian penyimpanan yang dibiarkan kosong memakai nilai bawaan', () => {
  const config = parseConfig({ ...BASE, ...S3, S3_FORCE_PATH_STYLE: '', S3_PLAYBACK: '' })
  assert.equal(config.s3?.forcePathStyle, false)
  assert.equal(config.s3?.playback, 'app')
  assert.equal(parseConfig({ ...BASE, STORAGE_DRIVER: '' }).storageDriver, 'disk')
  assert.throws(() => parseConfig({ ...BASE, RECORDING_STORAGE: '' }), /RECORDING_STORAGE sudah diganti STORAGE_DRIVER/)
})
