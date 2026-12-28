import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { loadLocks } from '@/server/services/data-source-service'
import { monitorSnapshot } from '@/server/services/overview-service'
import { openCarton, packableCount, stationOverview } from '@/server/services/packing-service'
import { purchaseOrderDetail } from '@/server/services/po-service'
import { loadStockPos } from '@/server/services/producer-stock-service'
import { printLabels } from '@/server/services/production-service'
import { printShipment, readyBatches } from '@/server/services/shipment-service'
import { closeJobRaw, jobIdOf } from '../support/issues'
import { PACKING_NOW, packingSetup } from '../support/packing'
import { shippingSetup } from '../support/shipping'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000041', ip: '10.0.0.41', userAgent: 'integration-test' }

test('pekerjaan yang ditutup tidak ikut di PO, stok, stasiun, atau kunci sumber', async () => {
  const { admin, staff, po } = await packingSetup()
  await closeJobRaw(await jobIdOf(po.number))
  assert.equal((await purchaseOrderDetail(admin, po.id, PACKING_NOW)).job, null)
  assert.equal((await loadLocks(db())).size, 0)
  assert.equal(await packableCount(staff), 0)
  assert.equal((await stationOverview(staff, PACKING_NOW)).pendingTotal, 0)
  assert.deepEqual((await loadStockPos()).find(row => row.product === po.product && row.qty === po.qty)?.cartons, [])
  await assert.rejects(openCarton(staff, { text: po.number }, meta, PACKING_NOW), /tidak ditemukan/)
  await assert.rejects(printLabels(admin, po.id, { from: 1, to: 1 }, meta, PACKING_NOW), /Isi tanggal produksi dulu/)
})

test('kardus pekerjaan yang ditutup tidak siap kirim dan tidak bisa dicetak di surat jalan baru', async () => {
  const { admin, po, po2 } = await shippingSetup()
  await closeJobRaw(await jobIdOf(po.number))
  const ready = await readyBatches(admin)
  assert.deepEqual(ready.batches.flatMap(batch => batch.pos.map(item => item.number)), [po2.number])
  await assert.rejects(printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW))
})

test('Monitor tidak menghitung Siap jalan dari pekerjaan yang ditutup', async () => {
  const { admin, po, po2 } = await shippingSetup()
  await printShipment(admin, { poIds: [po.id, po2.id], note: null }, meta, PACKING_NOW)
  const before = (await monitorSnapshot(admin, PACKING_NOW)).stats
  await closeJobRaw(await jobIdOf(po.number))
  const after = (await monitorSnapshot(admin, PACKING_NOW)).stats
  assert.deepEqual([before.readyToday, after.readyToday], [7, 5])
  assert.deepEqual([before.siapJalan, after.siapJalan], [7, 5])
})
