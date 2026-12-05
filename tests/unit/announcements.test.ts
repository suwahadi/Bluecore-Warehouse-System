import { test } from 'node:test'
import assert from 'node:assert/strict'
import { announcementError, audienceOf, currentOf, defaultUntil, isCurrent, jakartaDay, latestUntil } from '@/domain/announcements'

const TODAY = '2026-12-05'
const valid = { text: 'Kardus XL datang Senin.', until: TODAY, producerCount: 1 }

test('hari WIB: 23.30 UTC sudah hari berikutnya', () => {
  const late = new Date('2026-12-04T23:30:00Z')
  assert.equal(jakartaDay(late), '2026-12-05')
  assert.equal(defaultUntil(late), '2026-12-12')
  assert.equal(jakartaDay(new Date('2026-12-04T16:59:00Z')), '2026-12-04')
})

test('penerima mengikuti peran penulis', () => {
  assert.deepEqual([audienceOf('superadmin'), audienceOf('admin'), audienceOf('staff')], ['admin', 'staff', null])
})

test('pesan galat sesuai prototipe', () => {
  const late = 'Tanggal "Berlaku sampai" harus hari ini atau setelahnya.'
  assert.equal(announcementError({ ...valid, producerCount: 0 }, TODAY), 'Pilih produsen tujuan.')
  assert.equal(announcementError({ ...valid, text: '  \n ' }, TODAY), 'Isi pengumuman wajib diisi.')
  assert.equal(announcementError({ ...valid, text: 'a'.repeat(301) }, TODAY), 'Isi pengumuman maksimal 300 karakter.')
  assert.equal(announcementError({ ...valid, text: ` ${'a'.repeat(300)} ` }, TODAY), '')
  assert.equal(announcementError({ ...valid, until: '2026-12-04' }, TODAY), late)
  assert.equal(announcementError({ ...valid, until: '5-12-2026' }, TODAY), late)
  assert.equal(announcementError({ ...valid, until: '2027-02-31' }, TODAY), late)
  assert.equal(announcementError({ ...valid, until: '2027-13-01' }, TODAY), late)
  assert.equal(announcementError({ ...valid, until: '2028-02-29' }, '2028-02-01'), '')
  assert.equal(announcementError(valid, TODAY), '')
})

test('berlaku sampai paling lama 90 hari dari hari ini (WIB)', () => {
  assert.equal(latestUntil(TODAY), '2027-03-05')
  assert.equal(latestUntil('2028-12-31'), '2029-03-31')
  assert.equal(announcementError({ ...valid, until: '2027-03-05' }, TODAY), '')
  assert.equal(announcementError({ ...valid, until: '2027-03-06' }, TODAY), 'Tanggal "Berlaku sampai" paling lama 90 hari dari hari ini.')
  assert.equal(announcementError({ ...valid, until: '2062-12-12' }, TODAY), 'Tanggal "Berlaku sampai" paling lama 90 hari dari hari ini.')
})

test('berlaku sampai hari ini masih tampil, kemarin sudah lewat', () => {
  assert.equal(isCurrent({ until: TODAY }, TODAY), true)
  assert.equal(isCurrent({ until: '2026-12-04' }, TODAY), false)
  const items = [
    { id: 'baru', until: '2026-12-10' },
    { id: 'lewat', until: '2026-12-01' },
    { id: 'lama', until: TODAY },
  ]
  assert.deepEqual(
    currentOf(items, TODAY).map(item => item.id),
    ['baru', 'lama'],
  )
})
