import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertCanSignIn, assertNotSelf, assertProducerAdminRemains, assertSuperadminRemains, canManage, canView, type AccountRef } from '@/domain/account'
import { normalizeUsername, passwordProblem, USERNAME_PATTERN } from '@/domain/credentials'
import { AppError, rateLimited, type ErrorCode } from '@/domain/errors'
import { normalizePhone } from '@/domain/phone'

const fails = (code: ErrorCode, message?: string) => (error: unknown) => error instanceof AppError && error.code === code && (message === undefined || error.message === message)

const superadmin: AccountRef = { role: 'superadmin', producerId: null }
const cantigaAdmin: AccountRef = { role: 'admin', producerId: 'cantiga' }
const cantigaStaff: AccountRef = { role: 'staff', producerId: 'cantiga' }
const sjbAdmin: AccountRef = { role: 'admin', producerId: 'sjb' }
const sjbStaff: AccountRef = { role: 'staff', producerId: 'sjb' }

test('superadmin melihat semua akun tetapi hanya mengelola superadmin dan admin', () => {
  for (const target of [superadmin, cantigaAdmin, cantigaStaff, sjbStaff]) assert.equal(canView(superadmin, target), true)
  assert.equal(canManage(superadmin, superadmin), true)
  assert.equal(canManage(superadmin, cantigaAdmin), true)
  assert.equal(canManage(superadmin, cantigaStaff), false)
})

test('admin melihat akun produsennya dan hanya mengelola staf produsennya', () => {
  assert.equal(canView(cantigaAdmin, cantigaStaff), true)
  assert.equal(canView(cantigaAdmin, { role: 'admin', producerId: 'cantiga' }), true)
  assert.equal(canView(cantigaAdmin, sjbStaff), false)
  assert.equal(canView(cantigaAdmin, superadmin), false)
  assert.equal(canManage(cantigaAdmin, cantigaStaff), true)
  assert.equal(canManage(cantigaAdmin, { role: 'admin', producerId: 'cantiga' }), false)
  assert.equal(canManage(cantigaAdmin, sjbStaff), false)
  assert.equal(canManage(sjbAdmin, cantigaStaff), false)
})

test('staf dan admin tanpa produsen tidak melihat maupun mengelola siapa pun', () => {
  const orphan: AccountRef = { role: 'admin', producerId: null }
  for (const actor of [cantigaStaff, orphan]) {
    for (const target of [superadmin, cantigaAdmin, cantigaStaff, { role: 'staff', producerId: null } as AccountRef]) {
      assert.equal(canManage(actor, target), false)
    }
  }
  assert.equal(canView(orphan, { role: 'staff', producerId: null }), false)
})

test('superadmin terakhir dan admin terakhir sebuah produsen tidak boleh hilang', () => {
  assert.throws(() => assertSuperadminRemains(0), fails('LAST_SUPERADMIN', 'Sisakan setidaknya satu superadmin aktif.'))
  assert.doesNotThrow(() => assertSuperadminRemains(1))
  assert.throws(() => assertProducerAdminRemains(0, 'Cantiga'), fails('LAST_PRODUCER_ADMIN', 'Sisakan setidaknya satu admin aktif untuk Cantiga.'))
  assert.doesNotThrow(() => assertProducerAdminRemains(1, 'Cantiga'))
  assert.throws(() => assertNotSelf('u1', 'u1'), fails('SELF_CHANGE_FORBIDDEN'))
  assert.doesNotThrow(() => assertNotSelf('u1', 'u2'))
})

test('masuk hanya untuk akun aktif dengan produsen aktif', () => {
  assert.doesNotThrow(() => assertCanSignIn({ status: 'active', role: 'superadmin', producerStatus: null }))
  assert.doesNotThrow(() => assertCanSignIn({ status: 'active', role: 'staff', producerStatus: 'active' }))
  assert.throws(() => assertCanSignIn({ status: 'invited', role: 'staff', producerStatus: 'active' }), fails('ACCOUNT_INACTIVE', 'Akun belum aktif. Hubungi pengelola akun.'))
  assert.throws(() => assertCanSignIn({ status: 'inactive', role: 'admin', producerStatus: 'active' }), fails('ACCOUNT_INACTIVE'))
  assert.throws(() => assertCanSignIn({ status: 'active', role: 'admin', producerStatus: 'inactive' }), fails('PRODUCER_INACTIVE'))
  assert.throws(() => assertCanSignIn({ status: 'active', role: 'staff', producerStatus: null }), fails('PRODUCER_INACTIVE'))
})

test('username 3 sampai 32 karakter huruf kecil, angka, titik, garis bawah, tanda hubung', () => {
  for (const valid of ['abc', 'admin.cantiga', 'staf_01', 'a-b', 'x'.repeat(32)]) assert.match(valid, USERNAME_PATTERN)
  for (const invalid of ['ab', 'x'.repeat(33), '.admin', 'admin.', 'Admin', 'admin cantiga', 'admin@cantiga', '']) assert.doesNotMatch(invalid, USERNAME_PATTERN)
  assert.equal(normalizeUsername('  Admin.Cantiga '), 'admin.cantiga')
})

test('password minimal 8, maksimal 128 karakter, dan tidak sama dengan username', () => {
  assert.equal(passwordProblem('pendek7', 'staf'), 'Password minimal 8 karakter.')
  assert.equal(passwordProblem('x'.repeat(129), 'staf'), 'Password maksimal 128 karakter.')
  assert.equal(passwordProblem('Staf.Cantiga', 'staf.cantiga'), 'Password tidak boleh sama dengan username.')
  assert.equal(passwordProblem('kata sandi panjang', 'staf.cantiga'), null)
  assert.equal(passwordProblem('🔐🔐🔐🔐🔐🔐🔐🔐', 'staf'), null)
})

test('nomor HP diawali 08 atau 62 disimpan dalam bentuk 62, nomor lain ditolak', () => {
  assert.equal(normalizePhone('0812-3456-7890'), '6281234567890')
  assert.equal(normalizePhone('62 812 3456 7890'), '6281234567890')
  assert.equal(normalizePhone('+62 (812) 3456.7890'), '6281234567890')
  assert.equal(normalizePhone('0811234567'), '62811234567')
  assert.equal(normalizePhone('0812345678901'), '62812345678901')
  for (const invalid of ['812345678', '081234567', '08123456789012', '0212345678', '6221345678', '6208123456789', '+0812345678', '0812abc4567', '', '0800000000']) {
    assert.equal(normalizePhone(invalid), null, invalid)
  }
})

test('pesan batas percobaan memakai detik di bawah satu menit, selebihnya menit', () => {
  assert.equal(rateLimited(42).message, 'Terlalu banyak percobaan. Coba lagi dalam 42 detik.')
  assert.equal(rateLimited(61).message, 'Terlalu banyak percobaan. Coba lagi dalam 2 menit.')
  assert.equal(rateLimited(900).retryAfterSeconds, 900)
})
