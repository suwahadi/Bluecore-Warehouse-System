import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmAndSave } from '@/lib/confirm-save'
import type { ApiResult } from '@/lib/api-client'

const recorder = (results: ApiResult[]) => {
  const calls: Array<{ path: string; body: unknown }> = []
  const send = async (path: string, _method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<ApiResult> => {
    calls.push({ path, body })
    return results.shift() ?? { ok: true, status: 200, data: {} }
  }
  return { calls, send }
}

test('password kosong tidak mengirim apa pun', async () => {
  const { calls, send } = recorder([])
  assert.deepEqual(await confirmAndSave(send, '', '/api/v1/data-sources/po/imports/i1/apply', { note: null }), { kind: 'failed', message: 'Isi password.', clearPassword: false })
  assert.equal(calls.length, 0)
})

test('konfirmasi password lalu simpan', async () => {
  const { calls, send } = recorder([
    { ok: true, status: 200, data: { stepUpUntil: '2026-11-27T08:05:00.000Z' } },
    { ok: true, status: 200, data: { source: { source: 'po' } } },
  ])
  const result = await confirmAndSave(send, 'rahasia', '/api/v1/data-sources/po/imports/i1/apply', { note: 'Bulan Desember' })
  assert.deepEqual(result, { kind: 'saved', data: { source: { source: 'po' } } })
  assert.deepEqual(calls, [
    { path: '/api/v1/auth/step-up', body: { password: 'rahasia' } },
    { path: '/api/v1/data-sources/po/imports/i1/apply', body: { note: 'Bulan Desember' } },
  ])
})

test('password salah: pesan server, isian password dikosongkan', async () => {
  const { send } = recorder([{ ok: false, status: 403, data: { error: { code: 'PASSWORD_INVALID', message: 'Password salah. Perubahan tidak disimpan.' } } }])
  assert.deepEqual(await confirmAndSave(send, 'salah', '/x', {}), { kind: 'failed', message: 'Password salah. Perubahan tidak disimpan.', clearPassword: true })
})

test('konfirmasi kedaluwarsa saat simpan: minta password lagi tanpa membuang hasil periksa', async () => {
  const { send } = recorder([
    { ok: true, status: 200, data: {} },
    { ok: false, status: 403, data: { error: { code: 'STEP_UP_REQUIRED', message: 'Masukkan password Anda untuk melanjutkan.' } } },
  ])
  assert.deepEqual(await confirmAndSave(send, 'rahasia', '/x', {}), { kind: 'failed', message: 'Konfirmasi password sudah tidak berlaku. Masukkan password lagi.', clearPassword: true })
})

test('sesi berakhir di langkah mana pun', async () => {
  assert.deepEqual(await confirmAndSave(recorder([{ ok: false, status: 401, data: null }]).send, 'rahasia', '/x', {}), { kind: 'session-lost' })
  assert.deepEqual(await confirmAndSave(recorder([{ ok: true, status: 200, data: {} }, { ok: false, status: 401, data: null }]).send, 'rahasia', '/x', {}), { kind: 'session-lost' })
})

test('simpan ditolak karena sumber berubah: pesan server, password dipertahankan', async () => {
  const { send } = recorder([
    { ok: true, status: 200, data: {} },
    { ok: false, status: 409, data: { error: { code: 'VERSION_CONFLICT', message: 'Sumber ini baru diubah. Tutup, lalu periksa lagi.' } } },
  ])
  assert.deepEqual(await confirmAndSave(send, 'rahasia', '/x', {}), { kind: 'failed', message: 'Sumber ini baru diubah. Tutup, lalu periksa lagi.', clearPassword: false })
})

test('konfirmasi lalu PUT memakai method PUT', async () => {
  const calls: string[] = []
  const send = async (path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'): Promise<ApiResult> => {
    calls.push(`${method} ${path}`)
    return { ok: true, status: 200, data: {} }
  }
  const result = await confirmAndSave(send, 'rahasia', '/api/v1/shipping/recipient', { version: 0 }, 'PUT')
  assert.equal(result.kind, 'saved')
  assert.deepEqual(calls, ['POST /api/v1/auth/step-up', 'PUT /api/v1/shipping/recipient'])
})
