import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contentSecurityPolicy } from '@/proxy'

const S3 = { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://s3.example.test', S3_BUCKET: 'bucket' }

test('origin S3 hanya masuk media-src saat pemutaran langsung', () => {
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'direct', S3_FORCE_PATH_STYLE: 'true' }), /media-src 'self' https:\/\/s3\.example\.test(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'direct', S3_FORCE_PATH_STYLE: 'false' }), /media-src 'self' https:\/\/bucket\.s3\.example\.test(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'app' }), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', S3), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', { STORAGE_DRIVER: 'disk', S3_PLAYBACK: 'direct', S3_ENDPOINT: 'https://s3.example.test', S3_BUCKET: 'bucket' }), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'direct', S3_ENDPOINT: 'bukan alamat' }), /media-src 'self'(;|$)/)
})
