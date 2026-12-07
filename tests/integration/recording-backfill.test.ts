import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq, isNull } from 'drizzle-orm'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { packingCancellations, recordings } from '@/server/db/schema'
import { backfillRecordings } from '@/server/services/recording-backfill'
import { unpackCarton } from '@/server/services/packing-service'
import { contextOf, PACKING_NOW, packOne, packingSetup } from '../support/packing'
import { confirmStepUp } from './flows'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000031', ip: '10.0.0.31', userAgent: 'integration-test' }

test('isi ulang dari kardus dan pembatalan lama, sekali saja', async () => {
  const { cantigaId, staff, adminCookie, printed } = await packingSetup()
  const kept = await packOne(staff, printed[0]!, PACKING_NOW, { typedInputs: 1, wrongScans: 2 })
  const cancelled = await packOne(staff, printed[1]!, PACKING_NOW)
  await confirmStepUp(adminCookie)
  await unpackCarton(await contextOf(adminCookie), cancelled.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW)
  await db().delete(recordings)
  assert.deepEqual(await backfillRecordings(db()), { cartons: 1, cancellations: 1 })
  const [cancellation] = await db().select({ id: packingCancellations.id }).from(packingCancellations)
  const rows = await db()
    .select({
      producerId: recordings.producerId,
      cartonId: recordings.cartonId,
      packedBy: recordings.packedBy,
      station: recordings.station,
      typedInputs: recordings.typedInputs,
      wrongScans: recordings.wrongScans,
      scanned: recordings.scanned,
      weightGrams: recordings.weightGrams,
      weightCheck: recordings.weightCheck,
      bytes: recordings.bytes,
      deviceName: recordings.deviceName,
      markers: recordings.markers,
      cancellationId: recordings.cancellationId,
    })
    .from(recordings)
  const byCarton = new Map(rows.map(row => [row.cartonId, row]))
  assert.deepEqual(byCarton.get(kept.id), {
    producerId: cantigaId,
    cartonId: kept.id,
    packedBy: staff.userId,
    station: 'ST-01',
    typedInputs: 1,
    wrongScans: 2,
    scanned: printed[0]!.qty,
    weightGrams: 12550,
    weightCheck: 'sesuai',
    bytes: 2048,
    deviceName: 'PC Uji',
    markers: [],
    cancellationId: null,
  })
  assert.deepEqual(byCarton.get(cancelled.id), {
    producerId: cantigaId,
    cartonId: cancelled.id,
    packedBy: null,
    station: null,
    typedInputs: null,
    wrongScans: null,
    scanned: null,
    weightGrams: null,
    weightCheck: 'sesuai',
    bytes: 2048,
    deviceName: 'PC Uji',
    markers: [],
    cancellationId: cancellation?.id,
  })
  assert.deepEqual(await backfillRecordings(db()), { cartons: 0, cancellations: 0 })
  assert.equal((await db().select({ id: recordings.id }).from(recordings)).length, 2)
})

test('rekaman yang sudah tercatat tidak digandakan', async () => {
  const { staff, printed } = await packingSetup()
  const carton = await packOne(staff, printed[0]!, PACKING_NOW)
  assert.deepEqual(await backfillRecordings(db()), { cartons: 0, cancellations: 0 })
  assert.equal((await db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, carton.id))).length, 1)
  assert.equal((await db().select({ id: recordings.id }).from(recordings).where(isNull(recordings.cancellationId))).length, 1)
})
