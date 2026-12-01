import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sql } from 'drizzle-orm'
import { POST as loginRoute } from '@/app/api/v1/auth/login/route'
import { GET as meRoute } from '@/app/api/v1/auth/me/route'
import { PATCH as patchProducerRoute } from '@/app/api/v1/producers/[id]/route'
import { POST as createStationRoute } from '@/app/api/v1/stations/route'
import { POST as activateRoute } from '@/app/api/v1/users/[id]/activate/route'
import { POST as deactivateRoute } from '@/app/api/v1/users/[id]/deactivate/route'
import { POST as resetPasswordRoute } from '@/app/api/v1/users/[id]/password/route'
import { POST as roleRoute } from '@/app/api/v1/users/[id]/role/route'
import { GET as userRoute, PATCH as patchUserRoute } from '@/app/api/v1/users/[id]/route'
import { GET as listRoute, POST as createRoute } from '@/app/api/v1/users/route'
import { PHONE_RULE } from '@/domain/phone'
import { db } from '@/server/db/client'
import { listProducers } from '@/server/services/producer-service'
import { listAllUsers } from '@/server/services/user-service'
import { loadSession } from '@/server/sessions'
import { auditCount, call, createAccount, createProducer, errorCode, errorMessage, TEST_PASSWORD, useTestDatabase } from './harness'
import { confirmStepUp, login, signedIn, superadminWithStepUp } from './flows'

useTestDatabase()

type UserBody = { user: { id: string; username: string; role: string; status: string; version: number; email: string | null; phone: string | null; lastLoginAt: string | null; mustChangePassword: boolean; producer: { id: string } | null; station: { code: string } | null } }

const createUser = async (cookie: string, body: Record<string, unknown>) => {
  const response = await call(createRoute, { method: 'POST', cookie, body: { password: 'sementara-123', ...body } })
  return { response, data: response.status === 201 ? ((await response.json()) as UserBody).user : null }
}

const clearStepUp = () => db().execute(sql`update sessions set step_up_until = null`)

test('superadmin menambah admin produsen dan superadmin; superadmin baru wajib konfirmasi password', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const superadmin = await signedIn('superadmin', 'Superadmin Utama')
  const admin = await createUser(superadmin.cookie, { name: 'Admin Cantiga', username: 'Admin.Cantiga', role: 'admin', producerId, email: 'Admin@Cantiga.example' })
  assert.equal(admin.response.status, 201)
  assert.equal(admin.data?.username, 'admin.cantiga')
  assert.equal(admin.data?.email, 'admin@cantiga.example')
  assert.equal(admin.data?.producer?.id, producerId)
  assert.equal(admin.data?.mustChangePassword, true)
  assert.equal(await errorCode((await createUser(superadmin.cookie, { name: 'Admin Tanpa Produsen', username: 'admin.kosong', role: 'admin' })).response), 'VALIDATION_FAILED')
  assert.equal(await errorCode((await createUser(superadmin.cookie, { name: 'Staf Langsung', username: 'staf.langsung', role: 'staff', producerId })).response), 'OUT_OF_SCOPE')
  const second = { name: 'Superadmin Kedua', username: 'superadmin.kedua', role: 'superadmin' }
  assert.equal(await errorCode((await createUser(superadmin.cookie, second)).response), 'STEP_UP_REQUIRED')
  assert.equal((await confirmStepUp(superadmin.cookie)).status, 200)
  assert.equal((await createUser(superadmin.cookie, second)).response.status, 201)
  const duplicate = await createUser(superadmin.cookie, { name: 'Admin Ganda', username: 'admin.cantiga', role: 'admin', producerId })
  assert.equal(await errorMessage(duplicate.response), 'Username sudah dipakai akun lain.')
  const sameEmail = await createUser(superadmin.cookie, { name: 'Admin Email', username: 'admin.email', role: 'admin', producerId, email: 'ADMIN@cantiga.example' })
  assert.equal(await errorMessage(sameEmail.response), 'Email sudah digunakan akun lain.')
  assert.equal(await errorMessage((await createUser(superadmin.cookie, { name: 'Admin Lemah', username: 'admin.lemah', role: 'admin', producerId, password: 'admin.lemah' })).response), 'Password tidak boleh sama dengan username.')
})

test('admin hanya menambah staf untuk produsennya sendiri', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const sjb = await createProducer('SJBT', 'SJB')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const staff = await createUser(admin.cookie, { name: 'Staf Cantiga', username: 'staf.cantiga', role: 'staff' })
  assert.equal(staff.response.status, 201)
  assert.equal(staff.data?.producer?.id, cantiga)
  assert.equal(await errorCode((await createUser(admin.cookie, { name: 'Admin Baru', username: 'admin.baru', role: 'admin' })).response), 'OUT_OF_SCOPE')
  assert.equal(await errorCode((await createUser(admin.cookie, { name: 'Staf SJB', username: 'staf.sjb', role: 'staff', producerId: sjb })).response), 'OUT_OF_SCOPE')
  const station = (await (await call(createStationRoute, { method: 'POST', cookie: admin.cookie, body: { name: 'Meja Depan' } })).json()) as { station: { id: string } }
  const withStation = await createUser(admin.cookie, { name: 'Staf Meja', username: 'staf.meja', role: 'staff', defaultStationId: station.station.id })
  assert.equal(withStation.data?.station?.code, 'ST-01')
  const sjbAdmin = await signedIn('admin', 'Admin SJB', sjb)
  const foreignStation = await createUser(sjbAdmin.cookie, { name: 'Staf Nyasar', username: 'staf.nyasar', role: 'staff', defaultStationId: station.station.id })
  assert.equal(await errorCode(foreignStation.response), 'VALIDATION_FAILED')
})

test('admin hanya melihat akun produsennya; akun produsen lain dijawab tidak ditemukan', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const sjb = await createProducer('SJBT', 'SJB')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  await createAccount('staff', 'Staf Cantiga', { producerId: cantiga })
  const outsider = await createAccount('staff', 'Staf SJB', { producerId: sjb })
  await createAccount('superadmin', 'Superadmin Pusat')
  const list = (await (await call(listRoute, { cookie: admin.cookie })).json()) as { items: Array<{ username: string }> }
  assert.deepEqual(list.items.map(item => item.username), ['admin.cantiga', 'staf.cantiga'])
  assert.equal(await errorCode(await call(userRoute, { cookie: admin.cookie, params: { id: outsider.id } })), 'NOT_FOUND')
  assert.equal(await errorCode(await call(deactivateRoute, { method: 'POST', cookie: admin.cookie, params: { id: outsider.id }, body: { version: 1, reason: 'Coba lintas produsen' } })), 'NOT_FOUND')
  const superadmin = await signedIn('superadmin', 'Superadmin Utama')
  const all = (await (await call(listRoute, { cookie: superadmin.cookie, query: { producerId: sjb } })).json()) as { items: Array<{ username: string }> }
  assert.deepEqual(all.items.map(item => item.username), ['staf.sjb'])
})

test('akun yang terlihat tetapi bukan kelolaan ditolak dengan pesan di luar kelola', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const otherAdmin = await createAccount('admin', 'Admin Cantiga Dua', { producerId: cantiga })
  const response = await call(patchUserRoute, { method: 'PATCH', cookie: admin.cookie, params: { id: otherAdmin.id }, body: { version: 1, name: 'Diubah' } })
  assert.equal(await errorMessage(response), 'Akun ini di luar kelola Anda.')
  const superadmin = await signedIn('superadmin', 'Superadmin Utama')
  const staff = await createAccount('staff', 'Staf Cantiga', { producerId: cantiga })
  assert.equal(await errorCode(await call(resetPasswordRoute, { method: 'POST', cookie: superadmin.cookie, params: { id: staff.id }, body: { password: 'baru-sekali-1', reason: 'Lupa password' } })), 'OUT_OF_SCOPE')
  assert.equal(await auditCount('access.denied'), 2)
})

test('akun tidak bisa mengubah peran, status, atau password sementara dirinya sendiri', async () => {
  const superadmin = await superadminWithStepUp('Superadmin Utama')
  const self = { cookie: superadmin.cookie, params: { id: superadmin.id } }
  assert.equal(await errorCode(await call(roleRoute, { ...self, method: 'POST', body: { version: 1, role: 'admin', reason: 'Coba turun peran' } })), 'SELF_CHANGE_FORBIDDEN')
  assert.equal(await errorCode(await call(deactivateRoute, { ...self, method: 'POST', body: { version: 1, reason: 'Coba nonaktif' } })), 'SELF_CHANGE_FORBIDDEN')
  assert.equal(await errorCode(await call(resetPasswordRoute, { ...self, method: 'POST', body: { password: 'baru-sekali-1', reason: 'Coba' } })), 'SELF_CHANGE_FORBIDDEN')
})

test('dua superadmin yang saling menonaktifkan bersamaan: tepat satu berhasil', async () => {
  const first = await superadminWithStepUp('Superadmin Pagi')
  const second = await superadminWithStepUp('Superadmin Malam')
  const [a, b] = await Promise.all([
    call(deactivateRoute, { method: 'POST', cookie: first.cookie, params: { id: second.id }, body: { version: 1, reason: 'Uji bersamaan' } }),
    call(deactivateRoute, { method: 'POST', cookie: second.cookie, params: { id: first.id }, body: { version: 1, reason: 'Uji bersamaan' } }),
  ])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  assert.equal(await errorCode(a.status === 409 ? a : b), 'LAST_SUPERADMIN')
  assert.equal(await auditCount('user.deactivated'), 1)
})

test('admin terakhir sebuah produsen tidak bisa dinonaktifkan atau dipindah', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const sjb = await createProducer('SJBT', 'SJB')
  const superadmin = await superadminWithStepUp('Superadmin Utama')
  const only = await createAccount('admin', 'Admin Tunggal', { producerId: cantiga })
  const off = await call(deactivateRoute, { method: 'POST', cookie: superadmin.cookie, params: { id: only.id }, body: { version: 1, reason: 'Pindah kerja' } })
  assert.equal(await errorMessage(off), 'Sisakan setidaknya satu admin aktif untuk Cantiga.')
  const move = await call(roleRoute, { method: 'POST', cookie: superadmin.cookie, params: { id: only.id }, body: { version: 1, role: 'admin', producerId: sjb, reason: 'Pindah produsen' } })
  assert.equal(await errorCode(move), 'LAST_PRODUCER_ADMIN')
  await createAccount('admin', 'Admin Pengganti', { producerId: cantiga })
  assert.equal((await call(deactivateRoute, { method: 'POST', cookie: superadmin.cookie, params: { id: only.id }, body: { version: 1, reason: 'Pindah kerja' } })).status, 200)
})

test('ubah peran: superadmin ke admin wajib konfirmasi, mencabut sesi target, menolak versi lama', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const actor = await superadminWithStepUp('Superadmin Utama')
  const target = await signedIn('superadmin', 'Superadmin Turun')
  await clearStepUp()
  const body = { version: 1, role: 'admin', producerId: cantiga, reason: 'Pegang produsen Cantiga' }
  assert.equal(await errorCode(await call(roleRoute, { method: 'POST', cookie: actor.cookie, params: { id: target.id }, body })), 'STEP_UP_REQUIRED')
  assert.equal((await confirmStepUp(actor.cookie)).status, 200)
  const changed = await call(roleRoute, { method: 'POST', cookie: actor.cookie, params: { id: target.id }, body })
  assert.equal(changed.status, 200)
  assert.equal(((await changed.json()) as UserBody).user.producer?.id, cantiga)
  assert.equal((await call(meRoute, { cookie: target.cookie })).status, 401)
  assert.equal(await errorCode(await call(roleRoute, { method: 'POST', cookie: actor.cookie, params: { id: target.id }, body: { ...body, role: 'superadmin', producerId: null } })), 'VERSION_CONFLICT')
})

test('password sementara dari pengelola: sesi dicabut, kunci dibuka, wajib ganti saat masuk', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const staff = await signedIn('staff', 'Staf Lupa', cantiga)
  for (let index = 0; index < 10; index++) await call(loginRoute, { method: 'POST', body: { username: staff.username, password: 'salah' }, forwardedFor: `10.9.0.${index}` })
  const reset = await call(resetPasswordRoute, { method: 'POST', cookie: admin.cookie, params: { id: staff.id }, body: { password: 'sementara-456', reason: 'Lupa password' } })
  assert.equal(reset.status, 200)
  assert.equal(((await reset.json()) as UserBody).user.mustChangePassword, true)
  assert.equal((await call(meRoute, { cookie: staff.cookie })).status, 401)
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', body: { username: staff.username, password: TEST_PASSWORD } })), 'INVALID_CREDENTIALS')
  const next = await call(loginRoute, { method: 'POST', body: { username: staff.username, password: 'sementara-456' } })
  assert.equal(((await next.json()) as { mustChangePassword: boolean }).mustChangePassword, true)
})

test('nonaktif mencabut sesi; undangan diaktifkan lalu bisa masuk', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const staff = await signedIn('staff', 'Staf Cuti', cantiga)
  assert.equal((await call(deactivateRoute, { method: 'POST', cookie: admin.cookie, params: { id: staff.id }, body: { version: 1, reason: 'Cuti panjang' } })).status, 200)
  assert.equal((await call(meRoute, { cookie: staff.cookie })).status, 401)
  const invited = await createUser(admin.cookie, { name: 'Staf Undangan', username: 'staf.undangan', role: 'staff', status: 'invited' })
  assert.equal(invited.data?.status, 'invited')
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', body: { username: 'staf.undangan', password: 'sementara-123' } })), 'ACCOUNT_INACTIVE')
  assert.equal((await call(activateRoute, { method: 'POST', cookie: admin.cookie, params: { id: invited.data!.id }, body: { version: 1, reason: 'Mulai kerja' } })).status, 200)
  assert.ok(await login('staf.undangan', 'sementara-123'))
})

test('daftar produsen menghitung admin aktif per produsen', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const sjb = await createProducer('SJBT', 'SJB')
  await createProducer('DWPR', 'Dwi Prima')
  await createAccount('admin', 'Admin Cantiga Satu', { producerId: cantiga })
  await createAccount('admin', 'Admin Cantiga Dua', { producerId: cantiga })
  await createAccount('admin', 'Admin Cantiga Nonaktif', { producerId: cantiga, status: 'inactive' })
  await createAccount('staff', 'Staf Cantiga', { producerId: cantiga })
  await createAccount('admin', 'Admin SJB', { producerId: sjb })
  const counts = Object.fromEntries((await listProducers()).map(producer => [producer.code, producer.activeAdmins]))
  assert.deepEqual(counts, { CNTG: 2, SJBT: 1, DWPR: 0 })
})

test('produsen nonaktif: akun produsen itu tidak bisa masuk dan sesinya dicabut', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const superadmin = await signedIn('superadmin', 'Superadmin Utama')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const off = await call(patchProducerRoute, { method: 'PATCH', cookie: superadmin.cookie, params: { id: cantiga }, body: { version: 1, status: 'inactive' } })
  assert.equal(off.status, 200)
  assert.equal((await call(meRoute, { cookie: admin.cookie })).status, 401)
  assert.equal(await errorCode(await call(loginRoute, { method: 'POST', body: { username: admin.username, password: TEST_PASSWORD } })), 'PRODUCER_INACTIVE')
  assert.equal((await call(patchProducerRoute, { method: 'PATCH', cookie: superadmin.cookie, params: { id: cantiga }, body: { version: 2, status: 'active' } })).status, 200)
  assert.equal((await call(meRoute, { cookie: admin.cookie })).status, 401)
})

test('ubah data: email dinormalisasi, username unik, tanpa perubahan ditolak', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const staff = await createUser(admin.cookie, { name: 'Gita', username: 'gita', role: 'staff' })
  const updated = await call(patchUserRoute, { method: 'PATCH', cookie: admin.cookie, params: { id: staff.data!.id }, body: { version: 1, name: 'Gita Lestari', username: 'Gita.Lestari', email: 'GITA@bluecore.example' } })
  const user = ((await updated.json()) as UserBody).user
  assert.equal(user.username, 'gita.lestari')
  assert.equal(user.email, 'gita@bluecore.example')
  const taken = await call(patchUserRoute, { method: 'PATCH', cookie: admin.cookie, params: { id: staff.data!.id }, body: { version: 2, username: 'admin.cantiga' } })
  assert.equal(await errorMessage(taken), 'Username sudah dipakai akun lain.')
  const unchanged = await call(patchUserRoute, { method: 'PATCH', cookie: admin.cookie, params: { id: staff.data!.id }, body: { version: 2, name: 'Gita Lestari' } })
  assert.equal(await errorCode(unchanged), 'VALIDATION_FAILED')
})

test('nomor HP disimpan dalam bentuk 62, unik walau ditulis 08 atau +62, nomor bukan seluler ditolak', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const first = await createUser(admin.cookie, { name: 'Staf HP', username: 'staf.hp', role: 'staff', phone: '0812-3456-7890' })
  assert.equal(first.data?.phone, '6281234567890')
  const same = await createUser(admin.cookie, { name: 'Staf HP Dua', username: 'staf.hp.dua', role: 'staff', phone: '+62 812 3456 7890' })
  assert.equal(await errorMessage(same.response), 'Nomor HP sudah dipakai akun lain.')
  const landline = await createUser(admin.cookie, { name: 'Staf Rumah', username: 'staf.rumah', role: 'staff', phone: '021-5551234' })
  assert.equal(((await landline.response.json()) as { error: { fields: Record<string, string> } }).error.fields.phone, PHONE_RULE)
  const moved = await call(patchUserRoute, { method: 'PATCH', cookie: admin.cookie, params: { id: first.data!.id }, body: { version: 1, phone: '6281298765432' } })
  assert.equal(((await moved.json()) as UserBody).user.phone, '6281298765432')
  assert.equal((await createUser(admin.cookie, { name: 'Staf HP Tiga', username: 'staf.hp.tiga', role: 'staff', phone: '081234567890' })).response.status, 201)
  const cleared = await call(patchUserRoute, { method: 'PATCH', cookie: admin.cookie, params: { id: first.data!.id }, body: { version: 2, phone: null } })
  assert.equal(((await cleared.json()) as UserBody).user.phone, null)
})

test('login terakhir tercatat hanya saat masuk berhasil dan tidak mengubah versi akun', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const staff = await createAccount('staff', 'Staf Baru', { producerId: cantiga })
  const detail = async () => ((await (await call(userRoute, { cookie: admin.cookie, params: { id: staff.id } })).json()) as UserBody).user
  assert.equal((await detail()).lastLoginAt, null)
  await call(loginRoute, { method: 'POST', body: { username: staff.username, password: 'salah-sekali' } })
  assert.equal((await detail()).lastLoginAt, null)
  const startedAt = Date.now()
  await login(staff.username)
  const after = await detail()
  assert.ok(after.lastLoginAt && Date.parse(after.lastLoginAt) >= startedAt - 1000)
  assert.equal(after.version, 1)
})

test('daftar akun: cari nama atau username, filter peran, halaman berikutnya', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  for (const name of ['Hadi', 'Indah', 'Joko']) await createUser(admin.cookie, { name, username: `staf.${name.toLowerCase()}`, role: 'staff' })
  const found = (await (await call(listRoute, { cookie: admin.cookie, query: { q: 'staf.ind' } })).json()) as { items: Array<{ name: string }> }
  assert.deepEqual(found.items.map(item => item.name), ['Indah'])
  const firstPage = (await (await call(listRoute, { cookie: admin.cookie, query: { role: 'staff', limit: '2' } })).json()) as { items: Array<{ name: string }>; nextCursor: string }
  assert.deepEqual(firstPage.items.map(item => item.name), ['Hadi', 'Indah'])
  const secondPage = (await (await call(listRoute, { cookie: admin.cookie, query: { role: 'staff', limit: '2', cursor: firstPage.nextCursor } })).json()) as { items: Array<{ name: string }>; nextCursor: string | null }
  assert.deepEqual(secondPage.items.map(item => item.name), ['Joko'])
  assert.equal(secondPage.nextCursor, null)
  assert.equal(await errorCode(await call(userRoute, { cookie: admin.cookie, params: { id: 'bukan-uuid' } })), 'NOT_FOUND')
})

test('listAllUsers memuat semua akun dalam cakupan melewati batas 100 per halaman', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const sjb = await createProducer('SJBT', 'SJB')
  for (let index = 0; index < 105; index++) await createAccount('staff', `Staf ${String(index).padStart(3, '0')}`, { producerId: cantiga })
  await createAccount('staff', 'Staf SJB', { producerId: sjb })
  const superadmin = await signedIn('superadmin', 'Superadmin Utama')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const all = await listAllUsers((await loadSession(superadmin.cookie))!)
  assert.equal(all.length, 108)
  assert.deepEqual(all.slice(0, 2).map(user => user.name), ['Admin Cantiga', 'Staf 000'])
  const scoped = await listAllUsers((await loadSession(admin.cookie))!)
  assert.equal(scoped.length, 106)
  assert.ok(scoped.every(user => user.producer?.id === cantiga))
})

test('log audit tidak bisa diubah atau dihapus oleh user database aplikasi', async () => {
  await signedIn('superadmin', 'Superadmin Utama')
  const deniedBy = (command: string) => (error: unknown) => String((error as { cause?: unknown }).cause).includes(`${command} command denied`)
  await assert.rejects(db().execute(sql`update audit_events set action = 'x'`), deniedBy('UPDATE'))
  await assert.rejects(db().execute(sql`delete from audit_events`), deniedBy('DELETE'))
})
