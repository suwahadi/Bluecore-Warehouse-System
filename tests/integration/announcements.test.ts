import { test } from 'node:test'
import assert from 'node:assert/strict'
import { and, eq } from 'drizzle-orm'
import { POST as announcementCreateRoute } from '@/app/api/v1/announcements/route'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { announcements, auditEvents } from '@/server/db/schema'
import { announcementFeed, createAnnouncement, deleteAnnouncement, deletableAnnouncements } from '@/server/services/announcement-service'
import { contextOf, staffAt } from '../support/packing'
import { signedIn } from './flows'
import { auditCount, call, createProducer, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000051', ip: '10.0.0.51', userAgent: 'integration-test' }

const NOW = new Date('2026-12-05T03:00:00.000Z')

const UNTIL = '2026-12-12'

const ctxOf = async (role: 'superadmin' | 'admin', name: string, producerId: string | null = null) => contextOf((await signedIn(role, name, producerId)).cookie)

const setup = async () => {
  const cantigaId = await createProducer('CNTG', 'Cantiga')
  const binaId = await createProducer('BINA', 'Bina')
  const tigaId = await createProducer('TIGA', 'Tiga Berkah')
  const superadmin = await ctxOf('superadmin', 'Superadmin Satu')
  const adminCantiga = await ctxOf('admin', 'Admin Cantiga', cantigaId)
  const adminBina = await ctxOf('admin', 'Admin Bina', binaId)
  const adminTiga = await ctxOf('admin', 'Admin Tiga', tigaId)
  const staffCantiga = (await staffAt(cantigaId, 'Staf Cantiga', 'ST-01')).ctx
  const staffBina = (await staffAt(binaId, 'Staf Bina', 'ST-02')).ctx
  return { cantigaId, binaId, tigaId, superadmin, adminCantiga, adminBina, adminTiga, staffCantiga, staffBina }
}

const texts = (items: Array<{ text: string }>) => items.map(item => item.text)

test('Superadmin menulis untuk Admin produsen terpilih; Admin lain dan Staf tidak melihat', async () => {
  const s = await setup()
  const created = await createAnnouncement(s.superadmin, { text: '  Kardus XL datang Senin.\nCetak mulai Senin.  ', until: UNTIL, producerIds: [s.cantigaId, s.binaId, s.cantigaId] }, meta, NOW)
  assert.equal(created.text, 'Kardus XL datang Senin.\nCetak mulai Senin.')
  assert.equal(created.audience, 'admin')
  assert.equal(created.by, 'Superadmin Satu')
  assert.deepEqual(created.producers.map(producer => producer.name), ['Bina', 'Cantiga'])
  assert.deepEqual(texts(await announcementFeed(s.adminCantiga)), [created.text])
  assert.deepEqual(texts(await announcementFeed(s.adminBina)), [created.text])
  assert.deepEqual(await announcementFeed(s.adminTiga), [])
  assert.deepEqual(await announcementFeed(s.staffCantiga), [])
  assert.deepEqual(await announcementFeed(s.superadmin), [])
  assert.deepEqual((await announcementFeed(s.adminCantiga))[0]?.producers, [])
  assert.deepEqual(
    (await deletableAnnouncements(s.superadmin)).map(item => [item.text, item.until, item.producers.map(producer => producer.name)]),
    [[created.text, UNTIL, ['Bina', 'Cantiga']]],
  )
  assert.equal(await auditCount('announcement.created'), 1)
})

test('Admin menulis untuk Staf produsennya; Staf produsen lain dan feed Admin tidak memuat', async () => {
  const s = await setup()
  const created = await createAnnouncement(s.adminCantiga, { text: 'Shift pagi mulai 07.00.', until: UNTIL }, meta, NOW)
  assert.equal(created.audience, 'staff')
  assert.deepEqual(created.producers.map(producer => producer.name), ['Cantiga'])
  assert.deepEqual(texts(await announcementFeed(s.staffCantiga)), ['Shift pagi mulai 07.00.'])
  assert.deepEqual(await announcementFeed(s.staffBina), [])
  assert.deepEqual(await announcementFeed(s.adminCantiga), [])
  assert.deepEqual(texts(await deletableAnnouncements(s.adminCantiga)), ['Shift pagi mulai 07.00.'])
  assert.deepEqual(texts(await deletableAnnouncements(s.superadmin)), ['Shift pagi mulai 07.00.'])
})

test('validasi: isi kosong, 301 karakter, tanggal kemarin, tanpa produsen, produsen nonaktif, Admin mengirim producerIds, Staf ditolak', async () => {
  const s = await setup()
  const inactiveId = await createProducer('LAMA', 'Produsen Lama', 'inactive')
  const failures: Array<[typeof s.superadmin, { text: string; until: string; producerIds?: string[] }, string]> = [
    [s.superadmin, { text: ' \n ', until: UNTIL, producerIds: [s.cantigaId] }, 'Isi pengumuman wajib diisi.'],
    [s.superadmin, { text: 'a'.repeat(301), until: UNTIL, producerIds: [s.cantigaId] }, 'Isi pengumuman maksimal 300 karakter.'],
    [s.superadmin, { text: 'Isi', until: '2026-12-04', producerIds: [s.cantigaId] }, 'Tanggal "Berlaku sampai" harus hari ini atau setelahnya.'],
    [s.superadmin, { text: 'Isi', until: '2027-02-31', producerIds: [s.cantigaId] }, 'Tanggal "Berlaku sampai" harus hari ini atau setelahnya.'],
    [s.superadmin, { text: 'Isi', until: '2027-03-06', producerIds: [s.cantigaId] }, 'Tanggal "Berlaku sampai" paling lama 90 hari dari hari ini.'],
    [s.superadmin, { text: 'Isi', until: UNTIL, producerIds: [] }, 'Pilih produsen tujuan.'],
    [s.superadmin, { text: 'Isi', until: UNTIL }, 'Pilih produsen tujuan.'],
    [s.superadmin, { text: 'Isi', until: UNTIL, producerIds: [s.cantigaId, inactiveId] }, 'Pilih produsen tujuan.'],
    [s.adminCantiga, { text: 'Isi', until: UNTIL, producerIds: [s.cantigaId] }, 'Admin menulis pengumuman untuk Staf produsennya sendiri.'],
  ]
  for (const [ctx, input, message] of failures) await assert.rejects(createAnnouncement(ctx, input, meta, NOW), { code: 'VALIDATION_FAILED', message })
  await assert.rejects(createAnnouncement(s.staffCantiga, { text: 'Isi', until: UNTIL }, meta, NOW), { code: 'FORBIDDEN' })
  assert.equal(await createAnnouncement(s.superadmin, { text: 'a'.repeat(300), until: '2026-12-05', producerIds: [s.cantigaId] }, meta, NOW).then(item => item.text.length), 300)
  assert.equal((await db().select({ id: announcements.id }).from(announcements)).length, 1)
})

test('hapus: Admin hanya miliknya, Superadmin boleh semua pengumuman, hapus ulang NOT_FOUND, hilang dari feed', async () => {
  const s = await setup()
  const other = await ctxOf('superadmin', 'Superadmin Dua')
  const adminCantigaDua = await ctxOf('admin', 'Admin Cantiga Dua', s.cantigaId)
  const forAdmins = await createAnnouncement(s.superadmin, { text: 'Libur Jumat.', until: UNTIL, producerIds: [s.cantigaId] }, meta, NOW)
  const forStaff = await createAnnouncement(s.adminCantiga, { text: 'Shift pagi.', until: UNTIL }, meta, NOW)
  await assert.rejects(deleteAnnouncement(s.adminCantiga, forAdmins.id, meta, NOW), { code: 'NOT_FOUND' })
  await assert.rejects(deleteAnnouncement(adminCantigaDua, forStaff.id, meta, NOW), { code: 'NOT_FOUND' })
  await assert.rejects(deleteAnnouncement(s.adminBina, forStaff.id, meta, NOW), { code: 'NOT_FOUND' })
  await assert.rejects(deleteAnnouncement(s.staffCantiga, forStaff.id, meta, NOW), { code: 'FORBIDDEN' })
  assert.deepEqual(await deletableAnnouncements(adminCantigaDua), [])
  assert.deepEqual(
    (await deletableAnnouncements(other)).map(item => [item.text, item.audience, item.by, item.producers.map(producer => producer.name)]),
    [
      ['Shift pagi.', 'staff', 'Admin Cantiga', ['Cantiga']],
      ['Libur Jumat.', 'admin', 'Superadmin Satu', ['Cantiga']],
    ],
  )
  await deleteAnnouncement(other, forAdmins.id, meta, NOW)
  await deleteAnnouncement(other, forStaff.id, meta, NOW)
  assert.deepEqual(await announcementFeed(s.adminCantiga), [])
  assert.deepEqual(await announcementFeed(s.staffCantiga), [])
  assert.deepEqual(await deletableAnnouncements(s.superadmin), [])
  assert.deepEqual(await deletableAnnouncements(s.adminCantiga), [])
  await assert.rejects(deleteAnnouncement(s.superadmin, forAdmins.id, meta, NOW), { code: 'NOT_FOUND' })
  const [audit] = await db().select({ before: auditEvents.before, actor: auditEvents.actorUserId }).from(auditEvents).where(and(eq(auditEvents.action, 'announcement.deleted'), eq(auditEvents.targetId, forStaff.id)))
  assert.deepEqual(audit, { before: { text: 'Shift pagi.', createdBy: s.adminCantiga.userId }, actor: other.userId })
  assert.equal(await auditCount('announcement.deleted'), 2)
})

test('feed terbaru dulu dan memuat yang sudah lewat', async () => {
  const s = await setup()
  await createAnnouncement(s.adminCantiga, { text: 'Lama', until: '2026-12-05' }, meta, NOW)
  const later = new Date('2026-12-08T03:00:00.000Z')
  await createAnnouncement(s.adminCantiga, { text: 'Baru', until: '2026-12-09' }, meta, later)
  assert.deepEqual(
    (await announcementFeed(s.staffCantiga)).map(item => [item.text, item.until, item.by]),
    [
      ['Baru', '2026-12-09', 'Admin Cantiga'],
      ['Lama', '2026-12-05', 'Admin Cantiga'],
    ],
  )
})

test('API menolak tanggal yang tidak ada di kalender dengan 400, bukan galat server', async () => {
  const cantigaId = await createProducer('CNTG', 'Cantiga')
  const { cookie } = await signedIn('superadmin', 'Superadmin Satu')
  for (const until of ['2099-02-31', '2099-13-01', '']) {
    const response = await call(announcementCreateRoute, { method: 'POST', cookie, body: { text: 'Isi', until, producerIds: [cantigaId] } })
    assert.equal(response.status, 400, until)
    assert.equal(await errorCode(response), 'VALIDATION_FAILED')
    const body = (await response.json()) as { error: { fields?: Record<string, string> } }
    assert.equal(body.error.fields?.until, 'Tanggal "Berlaku sampai" harus hari ini atau setelahnya.')
  }
  assert.equal(await db().$count(announcements), 0)
})
