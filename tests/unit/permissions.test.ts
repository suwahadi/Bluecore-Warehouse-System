import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PERMISSION_KEYS, PERMISSIONS, permissionNeedsStepUp, permissionsFor, roleHas } from '@/domain/permissions'
import { ROLES } from '@/domain/roles'

const phaseOne = PERMISSION_KEYS.filter(key => key.startsWith('user.') || key.startsWith('producer.') || key.startsWith('station.') || ['session.manage', 'audit.read', 'role.read'].includes(key))

test('staf hanya mendapat beranda, picking, checking, dan packing', () => {
  assert.deepEqual(permissionsFor('staff').sort(), ['floor.checking', 'floor.packing', 'floor.picking', 'home.view'])
})

test('staf tidak memegang satu pun izin pengelolaan tahap 1', () => {
  for (const key of phaseOne) assert.equal(roleHas('staff', key), false, key)
})

test('superadmin mengelola akun, produsen, sesi, audit, dan peran, tetapi tidak stasiun', () => {
  const granted = phaseOne.filter(key => roleHas('superadmin', key)).sort()
  assert.deepEqual(granted, ['audit.read', 'producer.manage', 'producer.read', 'role.read', 'session.manage', 'user.manage', 'user.read'])
})

test('admin mengelola akun, sesi, dan stasiun produsennya, tanpa produsen dan audit', () => {
  const granted = phaseOne.filter(key => roleHas('admin', key)).sort()
  assert.deepEqual(granted, ['role.read', 'session.manage', 'station.manage', 'station.read', 'user.manage', 'user.read'])
})

test('superadmin hanya membaca data operasional dan tidak bekerja di lantai gudang', () => {
  for (const key of ['stock.manage', 'production.manage', 'floor.picking', 'floor.packing', 'approval.manage']) assert.equal(roleHas('superadmin', key), false, key)
  for (const key of ['stock.read', 'purchase.read', 'video.read']) assert.equal(roleHas('superadmin', key), true, key)
})

test('izin yang tidak dikenal selalu ditolak untuk semua peran', () => {
  for (const role of ROLES) {
    assert.equal(roleHas(role, 'user.delete'), false)
    assert.equal(roleHas(role, ''), false)
    assert.equal(roleHas(role, 'toString'), false)
  }
})

test('tidak ada izin yang memaksa konfirmasi password untuk setiap pemakaian; simpan sumber data meminta step-up di rutenya', () => {
  assert.deepEqual(PERMISSION_KEYS.filter(permissionNeedsStepUp), [])
})

test('menghubungkan sumber data masuk tahap 1, khusus Superadmin', () => {
  assert.deepEqual(PERMISSIONS['data.manage'], { label: 'Menghubungkan sumber data sistem', phase: 1, roles: ['superadmin'], stepUp: false })
})

test('izin PO fase 1: baca untuk Superadmin dan Admin, kelola untuk Superadmin, produksi untuk Admin', () => {
  assert.deepEqual([PERMISSIONS['purchase.read'].phase, [...PERMISSIONS['purchase.read'].roles]], [1, ['superadmin', 'admin']])
  assert.deepEqual([PERMISSIONS['purchase.manage'].label, [...PERMISSIONS['purchase.manage'].roles]], ['Membuat, mengubah, dan menghapus PO', ['superadmin']])
  assert.deepEqual([PERMISSIONS['production.manage'].label, [...PERMISSIONS['production.manage'].roles]], ['Mengisi tanggal produksi dan mencetak label kardus', ['admin']])
})

test('floor.packing masuk fase 1 untuk Admin dan Staf', () => {
  assert.equal(PERMISSIONS['floor.packing'].phase, 1)
  assert.deepEqual([...PERMISSIONS['floor.packing'].roles], ['admin', 'staff'])
})

test('izin pengiriman: baca dan data pengirim untuk Superadmin dan Admin, kelola hanya Admin, penerima hanya Superadmin', () => {
  assert.equal(roleHas('admin', 'shipping.manage'), true)
  assert.equal(roleHas('superadmin', 'shipping.manage'), false)
  assert.equal(roleHas('staff', 'shipping.read'), false)
  assert.equal(roleHas('superadmin', 'shipping.read'), true)
  assert.equal(roleHas('admin', 'shipping.sender'), true)
  assert.equal(roleHas('superadmin', 'shipping.sender'), true)
  assert.equal(roleHas('superadmin', 'shipping.recipient'), true)
  assert.equal(roleHas('admin', 'shipping.recipient'), false)
  assert.equal(PERMISSIONS['reprint.decide'].label, 'Menyetujui atau menolak cetak ulang label dan surat jalan dari Admin produsen')
})

test('menulis pengumuman: Superadmin dan Admin, bukan Staf', () => {
  assert.equal(roleHas('superadmin', 'announcement.write'), true)
  assert.equal(roleHas('admin', 'announcement.write'), true)
  assert.equal(roleHas('staff', 'announcement.write'), false)
  assert.equal(PERMISSIONS['announcement.write'].label, 'Menulis pengumuman: Superadmin untuk Admin dan boleh menghapus pengumuman siapa pun, Admin untuk Staf produsennya')
})

test('arsip video: Superadmin dan Admin melihat dan menandai, Staf tidak', () => {
  assert.deepEqual([PERMISSIONS['video.read'].phase, [...PERMISSIONS['video.read'].roles]], [1, ['superadmin', 'admin']])
  assert.deepEqual(PERMISSIONS['video.hold'], { label: 'Menandai rekaman dengan Legal hold. Tanda Superadmin hanya dilepas Superadmin', phase: 1, roles: ['superadmin', 'admin'], stepUp: false })
  assert.equal(roleHas('staff', 'video.read'), false)
  assert.equal(roleHas('staff', 'video.hold'), false)
})

test('sop.read tahap 1 untuk Superadmin dan Admin, tanpa Staf', () => {
  assert.deepEqual([PERMISSIONS['sop.read'].phase, [...PERMISSIONS['sop.read'].roles]], [1, ['superadmin', 'admin']])
})
