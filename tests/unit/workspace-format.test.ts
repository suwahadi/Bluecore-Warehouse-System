import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatDateTime, formatDay, formatDeliveryTime, formatFileSize, formatLastLogin, formatShipmentTime, initials } from '@/lib/format'

test('inisial avatar mengikuti prototipe', () => {
  assert.equal(initials('Admin Cantiga'), 'AC')
  assert.equal(initials('Superadmin'), 'S')
  assert.equal(initials('Staf Cantiga Satu'), 'SC')
})

test('login terakhir dalam zona Jakarta', () => {
  assert.equal(formatLastLogin('2026-11-26T07:05:00.000Z'), 'Login terakhir 26 Nov 2026, 14.05')
  assert.equal(formatLastLogin(null), 'Belum pernah login')
})

test('waktu versi sumber data dalam zona Jakarta, seperti prototipe', () => {
  assert.equal(formatDateTime('2026-11-24T17:00:00.000Z'), '25 Nov 2026, 00.00')
  assert.equal(formatDateTime(new Date('2026-11-27T07:30:00.000Z')), '27 Nov 2026, 14.30')
})

test('tanggal PO ditulis seperti prototipe, kosong menjadi tanda pisah', () => {
  assert.equal(formatDay('2026-11-20'), '20 Nov 2026')
  assert.equal(formatDay(''), '—')
})

test('waktu surat jalan memakai Jakarta: dd MMM, HH.mm dan d MMM yyyy, HH.mm', () => {
  assert.equal(formatShipmentTime('2026-12-03T07:05:00.000Z'), '03 Des, 14.05')
  assert.equal(formatDeliveryTime('2026-12-03T07:05:00.000Z'), '3 Des 2026, 14.05')
})

test('ukuran file bukti surat jalan dalam KB atau MB', () => {
  assert.equal(formatFileSize(300), '1 KB')
  assert.equal(formatFileSize(350 * 1024), '350 KB')
  assert.equal(formatFileSize(Math.round(2.46 * 1024 * 1024)), '2,5 MB')
  assert.equal(formatFileSize(10 * 1024 * 1024), '10 MB')
})
