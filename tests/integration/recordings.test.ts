import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asc, eq } from 'drizzle-orm'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { packingCancellations, recordings } from '@/server/db/schema'
import { closeCarton, openCarton, unpackCarton } from '@/server/services/packing-service'
import { POST as closeRoute } from '@/app/api/v1/packing/cartons/[id]/close/route'
import { contextOf, PACKING_NOW, packOne, packingSetup, recordingFor } from '../support/packing'
import { confirmStepUp } from './flows'
import { call, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000021', ip: '10.0.0.21', userAgent: 'integration-test' }

test('menutup kardus mencatat satu baris rekaman lengkap', async () => {
  const { cantigaId, staff, printed } = await packingSetup()
  const carton = await packOne(staff, printed[0]!, PACKING_NOW, { typedInputs: 2, wrongScans: 1 })
  const rows = await db().select().from(recordings)
  assert.equal(rows.length, 1)
  const row = rows[0]!
  assert.deepEqual(
    {
      producerId: row.producerId,
      cartonId: row.cartonId,
      packedBy: row.packedBy,
      station: row.station,
      bytes: row.bytes,
      sha256: row.sha256,
      typedInputs: row.typedInputs,
      wrongScans: row.wrongScans,
      weightGrams: row.weightGrams,
      weightCheck: row.weightCheck,
      storageKey: row.storageKey,
      markers: row.markers,
      cancellationId: row.cancellationId,
      startedAt: row.startedAt.toISOString(),
    },
    {
      producerId: cantigaId,
      cartonId: carton.id,
      packedBy: staff.userId,
      station: 'ST-01',
      bytes: 2048,
      sha256: 'b'.repeat(64),
      typedInputs: 2,
      wrongScans: 1,
      weightGrams: 12550,
      weightCheck: 'sesuai',
      storageKey: null,
      markers: [],
      cancellationId: null,
      startedAt: PACKING_NOW.toISOString(),
    },
  )
})

test('penanda waktu dari kios ikut tersimpan', async () => {
  const { staff, printed } = await packingSetup()
  const opened = await openCarton(staff, { text: printed[0]!.barcode ?? '' }, meta, PACKING_NOW)
  const markers = [{ at: 1200, text: 'Label discan: CNTG-26-0001-001' }]
  await closeCarton(staff, opened.carton.id, opened.openId, { scanned: printed[0]!.qty, weightGrams: 12550, recording: recordingFor(opened.carton.code, PACKING_NOW), labelText: printed[0]!.barcode ?? '', weightConfirmation: null, markers }, meta, PACKING_NOW)
  const [row] = await db().select({ markers: recordings.markers }).from(recordings)
  assert.deepEqual(row?.markers, markers)
})

test('tutup ulang dengan rekaman yang sama tidak membuat baris kedua', async () => {
  const { staff, printed } = await packingSetup()
  const opened = await openCarton(staff, { text: printed[0]!.barcode ?? '' }, meta, PACKING_NOW)
  const input = { scanned: printed[0]!.qty, weightGrams: 12550, recording: recordingFor(opened.carton.code, PACKING_NOW), labelText: printed[0]!.barcode ?? '', weightConfirmation: null }
  await closeCarton(staff, opened.carton.id, opened.openId, input, meta, PACKING_NOW)
  await closeCarton(staff, opened.carton.id, opened.openId, input, meta, PACKING_NOW)
  assert.equal((await db().select({ id: recordings.id }).from(recordings)).length, 1)
})

test('batalkan packing menautkan rekaman ke pembatalan dan kardus bisa dipacking ulang dengan rekaman baru', async () => {
  const { staff, adminCookie, printed } = await packingSetup()
  const closed = await packOne(staff, printed[0]!, PACKING_NOW)
  await confirmStepUp(adminCookie)
  await unpackCarton(await contextOf(adminCookie), closed.id, { reason: 'isi tertukar', packedAt: PACKING_NOW.toISOString() }, meta, PACKING_NOW)
  const [cancellation] = await db().select({ id: packingCancellations.id }).from(packingCancellations).where(eq(packingCancellations.cartonId, closed.id))
  const later = new Date(PACKING_NOW.getTime() + 60_000)
  await packOne(staff, printed[0]!, later)
  const rows = await db().select({ startedAt: recordings.startedAt, cancellationId: recordings.cancellationId }).from(recordings).orderBy(asc(recordings.startedAt))
  assert.deepEqual(
    rows.map(row => row.cancellationId),
    [cancellation?.id, null],
  )
})

test('penanda terlalu banyak, terlalu panjang, atau negatif tetap menutup kardus', async () => {
  const { staff, staffCookie, printed } = await packingSetup()
  const opened = await openCarton(staff, { text: printed[0]!.barcode ?? '' }, meta, PACKING_NOW)
  const markers = [{ at: -40, text: `Barang salah: ${'Q'.repeat(300)}` }, ...Array.from({ length: 600 }, (_, index) => ({ at: index, text: 'Scan' }))]
  const response = await call(closeRoute, {
    method: 'POST',
    cookie: staffCookie,
    params: { id: opened.carton.id },
    body: { openId: opened.openId, scanned: printed[0]!.qty, weightGrams: 12550, recording: recordingFor(opened.carton.code, PACKING_NOW), labelText: printed[0]!.barcode ?? '', weightConfirmation: null, markers },
  })
  assert.equal(response.status, 200, await response.clone().text())
  const [row] = await db().select({ markers: recordings.markers }).from(recordings)
  assert.equal(row?.markers.length, 500)
  assert.deepEqual(row?.markers[0], { at: 0, text: `Barang salah: ${'Q'.repeat(146)}` })
})
