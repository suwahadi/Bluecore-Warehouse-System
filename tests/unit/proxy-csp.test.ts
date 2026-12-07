import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contentSecurityPolicy } from '@/proxy'

const S3 = { RECORDING_STORAGE: 's3', RECORDING_S3_ENDPOINT: 'https://s3.example.test', RECORDING_S3_BUCKET: 'bucket' }

test('video rekaman hanya boleh dimuat dari server sendiri atau storage S3 rekaman', () => {
  assert.match(contentSecurityPolicy('n', { ...S3, RECORDING_S3_FORCE_PATH_STYLE: 'true' }), /media-src 'self' https:\/\/s3\.example\.test(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, RECORDING_S3_FORCE_PATH_STYLE: 'false' }), /media-src 'self' https:\/\/bucket\.s3\.example\.test(;|$)/)
  assert.match(contentSecurityPolicy('n', { RECORDING_STORAGE: 'disk' }), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', { RECORDING_STORAGE: 's3', RECORDING_S3_ENDPOINT: 'bukan alamat', RECORDING_S3_BUCKET: 'bucket' }), /media-src 'self'(;|$)/)
})
