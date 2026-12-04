import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { db } from '@/server/db/client'
import { appSettings, reprintRequests, shipmentCartons, shipmentFiles, shipments } from '@/server/db/schema'
import { newId } from '@/server/security'
import { markPrepared, PROBIOMAX_SNAPSHOT } from '../support/production'
import { createAccount, createProducer, useTestDatabase } from './harness'

useTestDatabase()

test('migrasi 0012 membuat tabel pengiriman dan nilai pengajuan surat jalan', async () => {
  assert.deepEqual(await db().select().from(shipments), [])
  assert.deepEqual(await db().select().from(shipmentCartons), [])
  assert.deepEqual(await db().select().from(shipmentFiles), [])
  assert.deepEqual(await db().select().from(appSettings), [])
  const producerId = await createProducer('CNTG', 'Cantiga')
  const admin = await createAccount('admin', 'Admin Skema', { producerId })
  const jobId = await markPrepared(producerId, PROBIOMAX_SNAPSHOT.number, PROBIOMAX_SNAPSHOT, admin.id)
  const id = newId()
  await db().insert(reprintRequests).values({ id, producerId, jobId, kind: 'sj', label: 'Surat jalan SJ/CNTG/11-2026/001', reason: 'Kertas rusak', requestedBy: admin.id, requestedAt: new Date(), status: 'batal', shipmentId: null })
  const [row] = await db().select().from(reprintRequests).where(eq(reprintRequests.id, id))
  assert.equal(row?.kind, 'sj')
  assert.equal(row?.status, 'batal')
  assert.equal(row?.shipmentId, null)
})
