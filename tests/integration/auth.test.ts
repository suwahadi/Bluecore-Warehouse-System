import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { POST as loginRoute } from '@/app/api/v1/auth/login/route'
import { POST as logoutRoute } from '@/app/api/v1/auth/logout/route'
import { GET as meRoute } from '@/app/api/v1/auth/me/route'
import { PUT as passwordRoute } from '@/app/api/v1/auth/password/route'
import { GET as listUsersRoute } from '@/app/api/v1/users/route'
import { db } from '@/server/db/client'
import { auditEvents, sessions } from '@/server/db/schema'
import { auditCount, call, createAccount, createProducer, errorCode, errorMessage, sessionTokenFrom, TEST_PASSWORD, useTestDatabase } from './harness'
import { confirmStepUp, login, signedIn } from './flows'

useTestDatabase()

const attempt = (username: string, password: string, forwardedFor?: string) => call(loginRoute, { method: 'POST', body: { username, password }, forwardedFor })

test('login berhasil: username tanpa beda huruf besar, cookie HttpOnly, izin sesuai peran, tercatat di audit', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const staff = await createAccount('staff', 'Staf Cantiga', { producerId })
  const response = await attempt('  STAF.Cantiga ', TEST_PASSWORD)
  assert.equal(response.status, 200)
  const cookie = response.headers.get('set-cookie') ?? ''
  assert.match(cookie, /HttpOnly/)
  assert.match(cookie, /SameSite=Lax/)
  assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/)
  const me = await call(meRoute, { cookie: sessionTokenFrom(response) })
  const data = (await me.json()) as { user: { username: string; role: string; producer: { code: string } }; permissions: string[]; mustChangePassword: boolean }
  assert.equal(data.user.username, 'staf.cantiga')
  assert.equal(data.user.producer.code, 'CNTG')
  assert.equal(data.mustChangePassword, false)
  assert.ok(data.permissions.includes('floor.packing'))
  assert.ok(!data.permissions.includes('user.read'))
  const [event] = await db().select().from(auditEvents).where(eq(auditEvents.action, 'auth.login'))
  assert.equal(event?.outcome, 'success')
  assert.equal(event?.actorUserId, staff.id)
})

test('username salah dan password salah mendapat pesan yang sama, status akun hanya terlihat dengan password benar', async () => {
  const producerId = await createProducer('SJBT', 'SJB')
  const closedProducer = await createProducer('DWPR', 'Dwi Prima', 'inactive')
  await createAccount('admin', 'Admin SJB', { producerId })
  await createAccount('staff', 'Staf Undangan', { producerId, status: 'invited' })
  await createAccount('staff', 'Staf Lama', { producerId, status: 'inactive' })
  await createAccount('admin', 'Admin Dwi', { producerId: closedProducer })
  const cases: Array<[string, string, string]> = [
    ['tidak.ada', TEST_PASSWORD, 'INVALID_CREDENTIALS'],
    ['admin.sjb', 'password-salah', 'INVALID_CREDENTIALS'],
    ['staf.undangan', 'password-salah', 'INVALID_CREDENTIALS'],
    ['staf.undangan', TEST_PASSWORD, 'ACCOUNT_INACTIVE'],
    ['staf.lama', TEST_PASSWORD, 'ACCOUNT_INACTIVE'],
    ['admin.dwi', TEST_PASSWORD, 'PRODUCER_INACTIVE'],
  ]
  for (const [username, password, code] of cases) {
    const response = await attempt(username, password)
    assert.equal(await errorCode(response), code, `${username} ${password}`)
    assert.equal(response.headers.get('set-cookie'), null)
  }
  assert.equal(await errorMessage(await attempt('tidak.ada', 'x')), 'Username atau password salah.')
  assert.equal(await errorMessage(await attempt('admin.sjb', 'x')), 'Username atau password salah.')
  assert.equal(await errorMessage(await attempt('   ', 'x')), 'Isi username dan password.')
  assert.equal(await auditCount('auth.login'), cases.length + 2)
})

test('sepuluh password salah mengunci username itu, juga untuk password yang benar', async () => {
  await createAccount('superadmin', 'Superadmin Bluecore')
  for (let index = 0; index < 10; index++) {
    assert.equal(await errorCode(await attempt('superadmin.bluecore', `salah-${index}`, `10.0.1.${index}`)), 'INVALID_CREDENTIALS')
  }
  const blocked = await attempt('superadmin.bluecore', TEST_PASSWORD, '10.0.2.1')
  assert.equal(blocked.status, 429)
  assert.equal(await errorCode(blocked), 'RATE_LIMITED')
  assert.match((await errorMessage(blocked)) ?? '', /Coba lagi dalam \d+ menit\./)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
})

test('login berhasil membuka kembali hitungan password salah', async () => {
  await createAccount('superadmin', 'Superadmin Teliti')
  for (let round = 0; round < 2; round++) {
    for (let index = 0; index < 9; index++) assert.equal(await errorCode(await attempt('superadmin.teliti', 'salah', `10.1.${round}.${index}`)), 'INVALID_CREDENTIALS')
    assert.equal((await attempt('superadmin.teliti', TEST_PASSWORD, `10.2.${round}.1`)).status, 200)
  }
})

test('dua puluh percobaan dari satu IP dibatasi, dan IP yang sangat panjang tidak membuat galat server', async () => {
  for (let index = 0; index < 20; index++) assert.equal(await errorCode(await attempt(`orang.${index}`, 'x')), 'INVALID_CREDENTIALS')
  assert.equal(await errorCode(await attempt('orang.lain', 'x')), 'RATE_LIMITED')
  assert.equal(await errorCode(await attempt('orang.lain', 'x', 'x'.repeat(500))), 'INVALID_CREDENTIALS')
})

test('akun dengan password sementara: hanya me, logout, dan ganti password yang terbuka', async () => {
  const superadmin = await createAccount('superadmin', 'Superadmin Baru', { mustChangePassword: true })
  const response = await attempt(superadmin.username, TEST_PASSWORD)
  assert.equal(((await response.clone().json()) as { mustChangePassword: boolean }).mustChangePassword, true)
  const cookie = sessionTokenFrom(response)
  assert.equal((await call(meRoute, { cookie })).status, 200)
  assert.equal(await errorCode(await call(listUsersRoute, { cookie })), 'PASSWORD_CHANGE_REQUIRED')
  assert.equal(await errorCode(await confirmStepUp(cookie)), 'PASSWORD_CHANGE_REQUIRED')
  const change = (body: object) => call(passwordRoute, { method: 'PUT', cookie, body })
  assert.equal(await errorCode(await change({ currentPassword: 'bukan-ini', newPassword: 'password-baru-1' })), 'PASSWORD_INVALID')
  assert.equal(await errorCode(await change({ currentPassword: TEST_PASSWORD, newPassword: 'pendek' })), 'VALIDATION_FAILED')
  assert.equal(await errorMessage(await change({ currentPassword: TEST_PASSWORD, newPassword: 'Superadmin.Baru' })), 'Password tidak boleh sama dengan username.')
  assert.equal(await errorCode(await change({ currentPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD })), 'VALIDATION_FAILED')
  assert.equal((await change({ currentPassword: TEST_PASSWORD, newPassword: 'password-baru-1' })).status, 200)
  assert.equal((await call(listUsersRoute, { cookie })).status, 200)
  assert.equal(await errorCode(await attempt(superadmin.username, TEST_PASSWORD)), 'INVALID_CREDENTIALS')
  assert.ok(await login(superadmin.username, 'password-baru-1'))
  assert.equal(await auditCount('auth.password_changed'), 2)
})

test('ganti password mencabut sesi lain milik akun itu, sesi yang dipakai tetap berlaku', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Dua Perangkat', producerId)
  const otherDevice = await login(admin.username)
  const changed = await call(passwordRoute, { method: 'PUT', cookie: admin.cookie, body: { currentPassword: TEST_PASSWORD, newPassword: 'password-kedua-9' } })
  assert.equal(((await changed.json()) as { otherSessionsRevoked: number }).otherSessionsRevoked, 1)
  assert.equal((await call(meRoute, { cookie: admin.cookie })).status, 200)
  assert.equal((await call(meRoute, { cookie: otherDevice })).status, 401)
})

test('konfirmasi password untuk Superadmin dan Admin, bukan Staf; salah dicatat dan ditolak', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', producerId)
  assert.equal((await confirmStepUp(admin.cookie)).status, 200)
  const staff = await signedIn('staff', 'Staf Cantiga', producerId)
  assert.equal(await errorCode(await confirmStepUp(staff.cookie)), 'FORBIDDEN')
  const superadmin = await signedIn('superadmin', 'Superadmin Satu')
  assert.equal(await errorCode(await confirmStepUp(superadmin.cookie, 'salah-sekali')), 'PASSWORD_INVALID')
  const ok = await confirmStepUp(superadmin.cookie)
  assert.equal(ok.status, 200)
  assert.ok(Date.parse(((await ok.json()) as { stepUpUntil: string }).stepUpUntil) > Date.now())
  const failed = await db().select().from(auditEvents).where(eq(auditEvents.action, 'auth.step_up'))
  assert.deepEqual(failed.map(event => event.outcome).sort(), ['failed', 'success', 'success'])
})

test('keluar mencabut sesi dan menghapus cookie', async () => {
  const superadmin = await signedIn('superadmin', 'Superadmin Pulang')
  const response = await call(logoutRoute, { method: 'POST', cookie: superadmin.cookie })
  assert.equal(response.status, 204)
  assert.match(response.headers.get('set-cookie') ?? '', /Max-Age=0/)
  assert.equal(await errorCode(await call(meRoute, { cookie: superadmin.cookie })), 'UNAUTHENTICATED')
})

test('sesi berakhir setelah batas tidak aktif', async () => {
  const superadmin = await signedIn('superadmin', 'Superadmin Diam')
  await db().update(sessions).set({ idleExpiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, superadmin.id))
  assert.equal((await call(meRoute, { cookie: superadmin.cookie })).status, 401)
})

test('mutasi tanpa Origin yang sama ditolak sebelum diproses', async () => {
  const superadmin = await createAccount('superadmin', 'Superadmin Origin')
  for (const origin of [null, 'https://evil.example']) {
    const response = await call(loginRoute, { method: 'POST', origin, body: { username: superadmin.username, password: TEST_PASSWORD } })
    assert.equal(response.status, 403)
    assert.equal(await errorCode(response), 'ORIGIN_MISMATCH')
  }
  assert.equal(await auditCount('auth.login'), 0)
})

test('isi permintaan harus JSON, tanpa field asing, dan tidak terlalu besar', async () => {
  const notJson = await call(loginRoute, { method: 'POST', rawBody: 'username=a', contentType: 'application/x-www-form-urlencoded' })
  assert.equal(await errorCode(notJson), 'UNSUPPORTED_MEDIA_TYPE')
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', rawBody: '{"username":' })), 'VALIDATION_FAILED')
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', body: { username: 'a', password: 'b', role: 'superadmin' } })), 'VALIDATION_FAILED')
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', body: { username: 'a', password: 'x'.repeat(600) } })), 'VALIDATION_FAILED')
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', rawBody: JSON.stringify({ username: 'a', password: 'x'.repeat(70_000) }) })), 'PAYLOAD_TOO_LARGE')
})
