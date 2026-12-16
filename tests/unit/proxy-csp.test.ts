import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { config, contentSecurityPolicy, proxy, transportSecurity } from '@/proxy'

const S3 = { STORAGE_DRIVER: 's3', S3_ENDPOINT: 'https://s3.example.test', S3_BUCKET: 'bucket' }

test('origin S3 hanya masuk media-src saat pemutaran langsung', () => {
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'direct', S3_FORCE_PATH_STYLE: 'true' }), /media-src 'self' https:\/\/s3\.example\.test(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'direct', S3_FORCE_PATH_STYLE: 'false' }), /media-src 'self' https:\/\/bucket\.s3\.example\.test(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'app' }), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', S3), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', { STORAGE_DRIVER: 'disk', S3_PLAYBACK: 'direct', S3_ENDPOINT: 'https://s3.example.test', S3_BUCKET: 'bucket' }), /media-src 'self'(;|$)/)
  assert.match(contentSecurityPolicy('n', { ...S3, S3_PLAYBACK: 'direct', S3_ENDPOINT: 'bukan alamat' }), /media-src 'self'(;|$)/)
})

test('worker OCR boleh dimuat dari server sendiri', () => {
  assert.match(contentSecurityPolicy('n', {}), /worker-src 'self'(;|$)/)
})

test('aset OCR dilayani tanpa proxy sehingga worker memakai aturan sendiri', () => {
  const matcher = new RegExp(`^${config.matcher[0]?.source ?? ''}$`)
  for (const asset of ['/ocr/worker.min.js', '/ocr/core/tesseract-core-simd-lstm.wasm.js', '/ocr/lang/ind.traineddata.gz']) assert.doesNotMatch(asset, matcher, asset)
  assert.match('/ocrx', matcher)
})

test('HSTS hanya untuk APP_ORIGIN https', () => {
  assert.equal(transportSecurity({ APP_ORIGIN: 'https://vms.example.test' }), 'max-age=31536000; includeSubDomains')
  assert.equal(transportSecurity({ APP_ORIGIN: 'http://localhost:3000' }), undefined)
  assert.equal(transportSecurity({}), undefined)
})

test('HSTS dipasang saat berjalan pada halaman dan pengalihan ke login, karena image dibangun tanpa APP_ORIGIN', () => {
  const before = process.env.APP_ORIGIN
  process.env.APP_ORIGIN = 'https://vms.example.test'
  try {
    const page = proxy(new NextRequest('https://vms.example.test/po', { headers: { cookie: 'bc_session=token' } }))
    const redirect = proxy(new NextRequest('https://vms.example.test/po'))
    assert.equal(redirect.headers.get('location'), 'https://vms.example.test/login')
    for (const response of [page, redirect]) assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains')
  } finally {
    if (before === undefined) delete process.env.APP_ORIGIN
    else process.env.APP_ORIGIN = before
  }
})
