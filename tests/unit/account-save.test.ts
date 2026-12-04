import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountFormFor, planAccountSave, runSaveSteps, statusOptions, type AccountForm } from '@/app/management/account-save'
import type { ProducerView } from '@/server/services/producer-service'
import type { UserSummary } from '@/server/services/user-service'

const stamp = '2026-11-26T01:00:00.000Z'

const existingAdmin: UserSummary = {
  id: 'u-admin',
  name: 'Admin Cantiga',
  username: 'admin.cantiga',
  email: null,
  phone: null,
  role: 'admin',
  status: 'active',
  producer: { id: 'p1', code: 'CNTG', name: 'Cantiga' },
  station: null,
  mustChangePassword: false,
  passwordChangedAt: stamp,
  lastLoginAt: null,
  version: 7,
  createdAt: stamp,
  updatedAt: stamp,
}

const existingSuperadmin: UserSummary = { ...existingAdmin, id: 'u-super', name: 'Superadmin Dua', username: 'superadmin.dua', role: 'superadmin', producer: null }

const fromExisting = (user: UserSummary): AccountForm => ({
  name: user.name,
  username: user.username,
  password: '',
  email: user.email ?? '',
  phone: user.phone ?? '',
  role: user.role,
  producerId: user.producer?.id ?? null,
  stationId: user.station?.id ?? null,
  status: user.status,
  reason: '',
  confirmPassword: '',
})

const base: AccountForm = { name: 'Staf Baru', username: 'staf.baru', password: 'sementara-123', email: '', phone: '', role: 'staff', producerId: null, stationId: null, status: 'active', reason: '', confirmPassword: '' }

test('akun baru: satu langkah POST /users, email dan HP kosong dikirim null', () => {
  const plan = planAccountSave('actor', null, base)
  assert.deepEqual(plan.steps.map(step => [step.method, step.path]), [['POST', '/api/v1/users']])
  assert.equal(plan.steps[0]?.body.email, null)
  assert.equal(plan.steps[0]?.body.phone, null)
  assert.equal(plan.needsReason, false)
  assert.equal(plan.needsStepUp, false)
})

test('akun baru superadmin wajib konfirmasi password dan tidak membawa produsen atau stasiun', () => {
  const plan = planAccountSave('actor', null, { ...base, role: 'superadmin', producerId: 'p1', stationId: 's1' })
  assert.equal(plan.needsStepUp, true)
  assert.equal(plan.steps[0]?.body.producerId, null)
  assert.equal(plan.steps[0]?.body.defaultStationId, null)
})

test('edit lengkap berurutan: data, peran, status, password; alasan wajib', () => {
  const plan = planAccountSave('actor', existingAdmin, { ...fromExisting(existingAdmin), name: 'Nama Baru', producerId: 'p2', status: 'inactive', password: 'password-baru-1', reason: 'Pindah' })
  assert.deepEqual(plan.steps.map(step => step.path), [
    `/api/v1/users/${existingAdmin.id}`,
    `/api/v1/users/${existingAdmin.id}/role`,
    `/api/v1/users/${existingAdmin.id}/deactivate`,
    `/api/v1/users/${existingAdmin.id}/password`,
  ])
  assert.deepEqual(plan.steps[0]?.body, { name: 'Nama Baru' })
  assert.deepEqual(plan.steps[1]?.body, { role: 'admin', producerId: 'p2', reason: 'Pindah' })
  assert.deepEqual(plan.steps[3]?.body, { password: 'password-baru-1', reason: 'Pindah' })
  assert.equal(plan.needsReason, true)
  assert.equal(plan.needsStepUp, false)
})

test('edit hanya nama superadmin: tanpa alasan dan tanpa konfirmasi', () => {
  const plan = planAccountSave('actor', existingSuperadmin, { ...fromExisting(existingSuperadmin), name: 'Ganti Nama' })
  assert.deepEqual([plan.needsReason, plan.needsStepUp], [false, false])
})

test('edit status superadmin wajib konfirmasi', () => {
  assert.equal(planAccountSave('actor', existingSuperadmin, { ...fromExisting(existingSuperadmin), status: 'inactive' }).needsStepUp, true)
})

test('edit akun sendiri tidak pernah mengubah peran, status, atau password', () => {
  const self = planAccountSave(existingSuperadmin.id, existingSuperadmin, { ...fromExisting(existingSuperadmin), role: 'admin', status: 'inactive', password: 'x-y-z-1234' })
  assert.deepEqual(self.steps, [])
})

test('mengosongkan email dan HP mengirim null', () => {
  const plan = planAccountSave('actor', { ...existingAdmin, email: 'a@b.example', phone: '6281234567890' }, { ...fromExisting(existingAdmin), email: '', phone: '' })
  assert.deepEqual(plan.steps[0]?.body, { email: null, phone: null })
})

test('username, email, dan nomor HP yang sama dalam tulisan berbeda tidak dianggap berubah', () => {
  const existing = { ...existingAdmin, email: 'admin@cantiga.example', phone: '6281234567890' }
  const plan = planAccountSave('actor', existing, { ...fromExisting(existing), username: ' Admin.Cantiga ', email: 'Admin@Cantiga.example', phone: '0812-3456-7890' })
  assert.deepEqual(plan.steps, [])
})

test('pilihan status sesuai keadaan akun', () => {
  assert.deepEqual(statusOptions(null), ['active', 'invited'])
  assert.deepEqual(statusOptions('active'), ['active', 'inactive'])
  assert.deepEqual(statusOptions('inactive'), ['active', 'inactive'])
  assert.deepEqual(statusOptions('invited'), ['invited', 'active', 'inactive'])
})

test('runSaveSteps: konfirmasi dulu, versi diteruskan, berhenti di langkah gagal dengan daftar yang sudah tersimpan', async () => {
  const calls: Array<[string, unknown]> = []
  const send = async (path: string, _method: string, body?: unknown) => {
    calls.push([path, body])
    if (path.endsWith('/role')) return { ok: false, status: 409, data: { error: { message: 'Sisakan setidaknya satu admin aktif untuk Cantiga.' } } }
    return { ok: true, status: 200, data: { user: { ...existingAdmin, version: 8 }, stepUpUntil: 'x' } }
  }
  const plan = planAccountSave('actor', existingAdmin, { ...fromExisting(existingAdmin), name: 'Baru', producerId: 'p2', reason: 'Pindah' })
  const result = await runSaveSteps(plan.steps, { stepUpPassword: 'rahasia', initialVersion: 7, send })
  assert.equal(calls[0]?.[0], '/api/v1/auth/step-up')
  assert.equal((calls[1]?.[1] as { version: number }).version, 7)
  assert.equal((calls[2]?.[1] as { version: number }).version, 8)
  assert.deepEqual(result, {
    kind: 'failed',
    message: 'Data diri tersimpan. Perubahan peran ditolak: Sisakan setidaknya satu admin aktif untuk Cantiga.',
    saved: ['Data diri'],
    user: { ...existingAdmin, version: 8 },
  })
})

test('runSaveSteps: konfirmasi password salah menghentikan semua langkah', async () => {
  const calls: string[] = []
  const send = async (path: string) => {
    calls.push(path)
    return { ok: false, status: 403, data: { error: { message: 'Password salah. Perubahan tidak disimpan.' } } }
  }
  const plan = planAccountSave('actor', existingSuperadmin, { ...fromExisting(existingSuperadmin), status: 'inactive', reason: 'Cuti' })
  const result = await runSaveSteps(plan.steps, { stepUpPassword: 'salah', initialVersion: 7, send })
  assert.deepEqual(calls, ['/api/v1/auth/step-up'])
  assert.deepEqual(result, { kind: 'failed', message: 'Password salah. Perubahan tidak disimpan.', saved: [], user: null })
})

test('runSaveSteps: 401 berarti sesi berakhir', async () => {
  const send = async () => ({ ok: false, status: 401, data: null })
  assert.deepEqual(await runSaveSteps(planAccountSave('actor', null, base).steps, { stepUpPassword: null, initialVersion: null, send }), { kind: 'session-lost' })
})

test('runSaveSteps: tanpa langkah berarti tidak ada perubahan', async () => {
  const send = async () => ({ ok: true, status: 200, data: null })
  assert.deepEqual(await runSaveSteps([], { stepUpPassword: null, initialVersion: 7, send }), { kind: 'failed', message: 'Tidak ada data yang berubah.', saved: [], user: null })
})

test('runSaveSteps: jaringan putus memberi pesan jaringan', async () => {
  const send = async () => ({ ok: false, status: 0, data: null })
  const result = await runSaveSteps(planAccountSave('actor', null, base).steps, { stepUpPassword: null, initialVersion: null, send })
  assert.deepEqual(result, { kind: 'failed', message: 'Server belum bisa dihubungi. Periksa jaringan, lalu coba lagi.', saved: [], user: null })
})

test('password baru yang tidak memenuhi aturan ditolak sebelum langkah apa pun dikirim', () => {
  const edit = planAccountSave('actor', existingAdmin, { ...fromExisting(existingAdmin), name: 'Nama Baru', status: 'inactive', password: 'pendek', reason: 'Pindah' })
  assert.equal(edit.problem, 'Password minimal 8 karakter.')
  assert.equal(planAccountSave('actor', null, { ...base, password: 'staf.baru' }).problem, 'Password tidak boleh sama dengan username.')
  assert.equal(planAccountSave('actor', existingAdmin, { ...fromExisting(existingAdmin), name: 'Nama Baru' }).problem, null)
})

test('runSaveSteps: jaringan putus setelah langkah tersimpan tidak disebut ditolak', async () => {
  const send = async (path: string) => (path.endsWith('/role') ? { ok: false, status: 0, data: null } : { ok: true, status: 200, data: { user: { ...existingAdmin, version: 8 } } })
  const plan = planAccountSave('actor', existingAdmin, { ...fromExisting(existingAdmin), name: 'Baru', producerId: 'p2', reason: 'Pindah' })
  const result = await runSaveSteps(plan.steps, { stepUpPassword: null, initialVersion: 7, send })
  assert.equal(result.kind === 'failed' ? result.message : '', 'Data diri tersimpan. Perubahan peran belum pasti tersimpan karena koneksi terputus. Tutup dan buka lagi akun ini untuk melihat keadaan terbaru.')
})

const producerView = (overrides: Partial<ProducerView>): ProducerView => ({
  id: 'p',
  code: 'PRDS',
  name: 'Produsen',
  manufacturerNo: null,
  labelName: null,
  status: 'active',
  activeAdmins: 0,
  hasPurchaseOrders: false,
  version: 1,
  ...overrides,
})

test('form akun baru dari Tambah Admin memakai produsen yang diminta bila aktif', () => {
  const superadmin = { userId: 'u0', role: 'superadmin' as const, producerId: null, producerName: null }
  const producers = [producerView({ id: 'a', status: 'active' }), producerView({ id: 'b', status: 'active' }), producerView({ id: 'c', status: 'inactive' })]
  assert.deepEqual(
    ['b', 'c', 'zzz', null].map(id => accountFormFor(superadmin, null, producers, [], id).producerId),
    ['b', 'a', 'a', 'a'],
  )
  assert.equal(accountFormFor(superadmin, null, producers, [], 'b').role, 'admin')
  const admin = { userId: 'u1', role: 'admin' as const, producerId: 'a', producerName: 'A' }
  assert.equal(accountFormFor(admin, null, producers, [], 'b').producerId, 'a')
})
