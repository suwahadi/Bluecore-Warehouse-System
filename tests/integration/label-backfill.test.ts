import { test } from 'node:test'
import assert from 'node:assert/strict'
import { and, eq } from 'drizzle-orm'
import { cartonBarcode14 } from '@/domain/po/barcode'
import { db } from '@/server/db/client'
import { cartonPrints, cartons, productionJobs, reprintRequests } from '@/server/db/schema'
import { newId } from '@/server/security'
import { backfillLabels } from '@/server/services/label-backfill'
import { PROBIOMAX_SNAPSHOT } from '../support/production'
import { createAccount, createProducer, useTestDatabase } from './harness'

useTestDatabase()

const AT = new Date('2026-12-28T03:00:00.000Z')

type Seed = { producerId: string; adminId: string }

const barcodeOf = (serial: number, index: number): string => cartonBarcode14({ manufacturerNo: 2, serial, issuedYear: '2026', batch: 1, index })

const insertJob = async (seed: Seed, number: string, active: boolean | null = true): Promise<string> => {
  const id = newId()
  await db().insert(productionJobs).values({ id, producerId: seed.producerId, number, snapshot: { ...PROBIOMAX_SNAPSHOT, number, issued: '2026-12-20' }, lots: [], active, createdAt: AT, updatedAt: AT, updatedBy: seed.adminId })
  return id
}

const printLikeOldVersion = async (seed: Seed, jobId: string, code: string, barcodes: string[]): Promise<void> => {
  const cartonId = newId()
  await db().insert(cartons).values({ id: cartonId, jobId, index: Number(code.slice(-3)), code, createdAt: AT })
  await db().insert(cartonPrints).values(barcodes.map((barcode, position) => ({ id: newId(), cartonId, runId: newId(), printedAt: new Date(AT.getTime() + position), printedBy: seed.adminId, barcode })))
}

const insertRequest = async (seed: Seed, jobId: string, row: { kind: 'label' | 'batch'; cartonIndex: number | null; status: 'disetujui' | 'dipakai' }): Promise<void> => {
  await db().insert(reprintRequests).values({ id: newId(), producerId: seed.producerId, jobId, label: 'Uji', reason: 'label rusak', requestedBy: seed.adminId, requestedAt: AT, ...row })
}

const seedOldData = async () => {
  const producerId = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const seed: Seed = { producerId, adminId: (await createAccount('admin', 'Admin Lama', { producerId })).id }
  const printed = await insertJob(seed, 'PO.0047/CNTG/FLEXO/2027')
  const prepared = await insertJob(seed, 'PO.0048/CNTG/FLEXO/2027')
  await printLikeOldVersion(seed, printed, 'CNTG-26-0047-001', [barcodeOf(47, 1)])
  await printLikeOldVersion(seed, printed, 'CNTG-26-0047-002', [barcodeOf(47, 2), barcodeOf(47, 2)])
  await insertRequest(seed, printed, { kind: 'label', cartonIndex: 58, status: 'disetujui' })
  await insertRequest(seed, printed, { kind: 'label', cartonIndex: 59, status: 'dipakai' })
  await insertRequest(seed, printed, { kind: 'batch', cartonIndex: null, status: 'disetujui' })
  return { seed, prepared }
}

const jobLabels = async (number: string) => {
  const [job] = await db()
    .select({ issue: productionJobs.issue, active: productionJobs.active, labelYear: productionJobs.labelYear, labelBatch: productionJobs.labelBatch, labelSuffix: productionJobs.labelSuffix })
    .from(productionJobs)
    .where(eq(productionJobs.number, number))
  return job
}

const requestIndexes = async (kind: 'label' | 'batch', status: 'disetujui' | 'dipakai') => {
  const [row] = await db()
    .select({ cartonIndexes: reprintRequests.cartonIndexes, usedIndexes: reprintRequests.usedIndexes, pendingIndexes: reprintRequests.pendingIndexes })
    .from(reprintRequests)
    .where(and(eq(reprintRequests.kind, kind), eq(reprintRequests.status, status)))
  return row
}

test('data lama terisi dari barcode yang sudah dicetak, tanpa mengubah kode', async () => {
  await seedOldData()
  assert.deepEqual(await backfillLabels(db()), { cartons: 2, jobs: 1, requests: 3 })
  assert.deepEqual(await jobLabels('PO.0047/CNTG/FLEXO/2027'), { issue: 1, active: true, labelYear: 2026, labelBatch: 1, labelSuffix: 1 })
  assert.deepEqual(await jobLabels('PO.0048/CNTG/FLEXO/2027'), { issue: 1, active: true, labelYear: null, labelBatch: null, labelSuffix: null })
  const rows = await db().select({ code: cartons.code, barcode: cartons.barcode }).from(cartons).orderBy(cartons.code)
  assert.deepEqual(rows, [
    { code: 'CNTG-26-0047-001', barcode: barcodeOf(47, 1) },
    { code: 'CNTG-26-0047-002', barcode: barcodeOf(47, 2) },
  ])
  assert.deepEqual(await requestIndexes('label', 'disetujui'), { cartonIndexes: [58], usedIndexes: [], pendingIndexes: [] })
  assert.deepEqual(await requestIndexes('label', 'dipakai'), { cartonIndexes: [59], usedIndexes: [59], pendingIndexes: [] })
  assert.deepEqual(await requestIndexes('batch', 'disetujui'), { cartonIndexes: [], usedIndexes: [], pendingIndexes: [] })
})

test('dijalankan lagi tidak mengubah apa pun, dan mengisi label yang dicetak versi lama sesudahnya', async () => {
  const { seed, prepared } = await seedOldData()
  await backfillLabels(db())
  assert.deepEqual(await backfillLabels(db()), { cartons: 0, jobs: 0, requests: 0 })
  await printLikeOldVersion(seed, prepared, 'CNTG-26-0048-001', [barcodeOf(48, 1)])
  assert.deepEqual(await backfillLabels(db()), { cartons: 1, jobs: 1, requests: 0 })
})

test('satu pekerjaan aktif per nomor, bebas jumlah yang ditutup', async () => {
  const { seed } = await seedOldData()
  await insertJob(seed, 'PO.1/CNTG', null)
  await insertJob(seed, 'PO.1/CNTG', null)
  await insertJob(seed, 'PO.1/CNTG', true)
  await assert.rejects(insertJob(seed, 'PO.1/CNTG', true))
})
