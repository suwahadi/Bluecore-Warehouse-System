import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiDownload, apiUpload, errorMessageOf } from '@/lib/api-client'

test('pesan galat memakai pesan isian pertama bila ada', () => {
  const result = { ok: false, status: 400, data: { error: { code: 'VALIDATION_FAILED', message: 'Isian belum valid.', fields: { username: 'Username 3 sampai 32 karakter.' } } } }
  assert.equal(errorMessageOf(result), 'Username 3 sampai 32 karakter.')
})

test('pesan galat memakai pesan utama bila tidak ada isian', () => {
  assert.equal(errorMessageOf({ ok: false, status: 409, data: { error: { message: 'Username sudah dipakai akun lain.' } } }), 'Username sudah dipakai akun lain.')
})

test('tanpa jawaban server memakai pesan jaringan', () => {
  assert.equal(errorMessageOf({ ok: false, status: 0, data: null }), 'Server belum bisa dihubungi. Periksa jaringan, lalu coba lagi.')
})

test('unggah file mengirim octet-stream dan nama file yang di-encode', async () => {
  const original = globalThis.fetch
  const seen: Array<{ url: string; init: RequestInit | undefined }> = []
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), init })
    return new Response(JSON.stringify({ review: { id: 'r1' } }), { status: 201, headers: { 'content-type': 'application/json' } })
  }
  try {
    const result = await apiUpload('/api/v1/data-sources/po/imports', new File(['isi'], 'MASTER PO #1.xlsm'))
    assert.deepEqual([result.ok, result.status, result.data.review.id], [true, 201, 'r1'])
    const headers = new Headers(seen[0]?.init?.headers)
    assert.equal(seen[0]?.init?.method, 'POST')
    assert.equal(headers.get('content-type'), 'application/octet-stream')
    assert.equal(headers.get('x-file-name'), 'MASTER%20PO%20%231.xlsm')
  } finally {
    globalThis.fetch = original
  }
})

test('unggah file saat jaringan putus mengembalikan status 0', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  try {
    assert.deepEqual(await apiUpload('/api/v1/data-sources/po/imports', new File(['isi'], 'a.xlsx')), { ok: false, status: 0, data: null })
  } finally {
    globalThis.fetch = original
  }
})

test('unduhan mengembalikan isi berkas dan nama dari server', async () => {
  const original = globalThis.fetch
  const seen: Array<{ url: string; init: RequestInit | undefined }> = []
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), init })
    return new Response('isi berkas', { status: 200, headers: { 'content-disposition': 'attachment; filename="Master PO - 2026-12-28 10.15.xlsx"' } })
  }
  try {
    const result = await apiDownload('/api/v1/purchase-orders/export', { ids: null })
    assert.ok(result.ok)
    assert.deepEqual([result.file.name, await result.file.blob.text()], ['Master PO - 2026-12-28 10.15.xlsx', 'isi berkas'])
    assert.deepEqual([seen[0]?.init?.method, seen[0]?.init?.body], ['POST', '{"ids":null}'])
  } finally {
    globalThis.fetch = original
  }
})

test('unduhan yang ditolak membawa pesan server, jaringan putus memakai status 0', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'Tidak ada PO yang bisa diekspor.' } }), { status: 400 })
  try {
    const refused = await apiDownload('/api/v1/purchase-orders/export', { ids: [] })
    assert.deepEqual([refused.ok, refused.status, errorMessageOf(refused)], [false, 400, 'Tidak ada PO yang bisa diekspor.'])
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch')
    }
    assert.deepEqual(await apiDownload('/api/v1/purchase-orders/export', { ids: [] }), { ok: false, status: 0, data: null })
  } finally {
    globalThis.fetch = original
  }
})
