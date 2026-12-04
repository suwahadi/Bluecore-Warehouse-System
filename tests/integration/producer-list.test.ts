import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asc } from 'drizzle-orm'
import { PATCH as patchProducerRoute } from '@/app/api/v1/producers/[id]/route'
import { POST as createProducerRoute } from '@/app/api/v1/producers/route'
import { db } from '@/server/db/client'
import { auditEvents, manufacturers } from '@/server/db/schema'
import { producerListPage } from '@/server/services/producer-list-service'
import { contextOf, packingSetup } from '../support/packing'
import { setContacts, TEST_RECIPIENT, TEST_SENDER } from '../support/shipping'
import { superadminWithStepUp } from './flows'
import { call, createAccount, createProducer, useTestDatabase } from './harness'

useTestDatabase()

test('List Produsen: jumlah PO, akun aktif per peran, kontak surat jalan, dan usulan M', async () => {
  const { cantigaId, superadminCtx } = await packingSetup()
  await createProducer('TBBS', 'Tiga Berkah', 'inactive')
  await createAccount('staff', 'Staf Nonaktif', { producerId: cantigaId, status: 'inactive' })
  await setContacts(cantigaId)
  const page = await producerListPage(superadminCtx)
  assert.deepEqual(
    page.producers.map(row => [row.name, row.poCount, row.activeAdmins, row.activeStaff, row.address, row.phone, row.status]),
    [
      ['Cantiga', 2, 1, 1, TEST_SENDER.address, TEST_SENDER.phone, 'active'],
      ['Tiga Berkah', 0, 0, 0, null, null, 'inactive'],
    ],
  )
  assert.equal(page.suggestedManufacturerNo, 3)
  assert.deepEqual(page.manufacturers, await db().select({ m: manufacturers.m, name: manufacturers.name }).from(manufacturers).orderBy(asc(manufacturers.m)))
  assert.deepEqual(page.recipient.recipient, TEST_RECIPIENT)
})

test('Riwayat: terbaru di atas, nama produsen saat ini, pelaku, catatan, paling banyak 50', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Riwayat')
  const ctx = await contextOf(cookie)
  const created = (await (await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'CNTG', name: 'Cantiga', note: 'produsen baru' } })).json()).producer
  await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: created.id }, body: { version: created.version, name: 'CV. Cantiga', status: 'inactive' } })
  const first = await producerListPage(ctx)
  assert.deepEqual(
    first.history.map(row => [row.by, row.change, row.note]),
    [
      ['Superadmin Riwayat', 'Ubah CV. Cantiga: nama, status', null],
      ['Superadmin Riwayat', 'Tambah CV. Cantiga (CNTG)', 'produsen baru'],
    ],
  )
  const at = new Date('2026-12-01T00:00:00.000Z')
  await db()
    .insert(auditEvents)
    .values(Array.from({ length: 55 }, () => ({ occurredAt: at, action: 'shipping.sender_updated', outcome: 'success' as const, actorUserId: null, targetType: 'producer', targetId: 'tidak-ada' })))
  const many = await producerListPage(ctx)
  assert.equal(many.history.length, 50)
  assert.deepEqual([many.history[0]?.change, many.history.at(-1)?.by, many.history.at(-1)?.change, many.history.at(-1)?.note], ['Ubah CV. Cantiga: nama, status', null, 'Ubah alamat/telp —', null])
})

test('List Produsen hanya untuk Superadmin', async () => {
  const { admin, staff } = await packingSetup()
  await assert.rejects(producerListPage(admin), { code: 'FORBIDDEN' })
  await assert.rejects(producerListPage(staff), { code: 'FORBIDDEN' })
})
