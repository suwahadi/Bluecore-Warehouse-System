import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { purchaseOrders } from '@/server/db/schema'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { listPurchaseOrders } from '@/server/services/po-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { CANTIGA_ORDERS, eanFile, kartonFile, kodeFile, masterPoFile, type SourceFile } from '../support/source-files'
import { buildXlsx } from '../support/xlsx'
import { superadminWithStepUp } from './flows'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000004', ip: '10.0.0.8', userAgent: 'integration-test' }
const NOW = new Date('2026-11-18T03:00:00.000Z')
const PO_001 = 'PO.001/CNTG/FLEXO/2026'

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

const seeded = async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const superadmin = await superadminWithStepUp('Superadmin Kunci')
  const ctx = await loadSession(superadmin.cookie)
  assert.ok(ctx)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(ctx, source, file)
  return { cantiga, ctx }
}

const moreProbiomax = () => masterPoFile(CANTIGA_ORDERS.map((order, index) => (index === 0 ? { ...order, qty: 400 } : order)))
const laterProbiomax = () => masterPoFile(CANTIGA_ORDERS.map((order, index) => (index === 0 ? { ...order, deadline: 46350 } : order)))
const lockMessage = `${PO_001}: label kardus sudah dicetak, qty tidak bisa diubah.`

test('impor Master PO yang mengubah qty PO tercetak: Ganti terkunci, dan Ganti yang tetap dikirim ditolak', async () => {
  const { cantiga, ctx } = await seeded()
  await markPrinted(await markPrepared(cantiga, PO_001, PROBIOMAX_SNAPSHOT, ctx.userId), 1, 'CNTG-26-0001-001', null, ctx.userId)
  const review = await startImport(ctx, 'po', moreProbiomax())
  assert.deepEqual(review.problems, [])
  assert.equal(review.merge?.conflicts[0]?.locked, 'Label kardus sudah dicetak: qty tidak bisa diubah.')
  await assert.rejects(applyImport(ctx, 'po', review.id, { note: null, replace: [`${cantiga}:${PO_001}`] }, meta), { message: lockMessage })
})

test('PO tercetak dengan deadline berbeda tetap bisa diganti', async () => {
  const { cantiga, ctx } = await seeded()
  await markPrinted(await markPrepared(cantiga, PO_001, PROBIOMAX_SNAPSHOT, ctx.userId), 1, 'CNTG-26-0001-001', null, ctx.userId)
  const review = await startImport(ctx, 'po', laterProbiomax())
  assert.equal(review.merge?.conflicts[0]?.locked, null)
  await applyImport(ctx, 'po', review.id, { note: null, replace: [`${cantiga}:${PO_001}`] }, meta)
  const rows = await db().select().from(purchaseOrders)
  assert.equal(rows.find(row => row.number === PO_001)?.deadline, '2026-11-24')
})

test('impor Kode Produk yang mengganti kode produk PO tercetak tidak bisa disimpan', async () => {
  const { cantiga, ctx } = await seeded()
  await markPrinted(await markPrepared(cantiga, PO_001, PROBIOMAX_SNAPSHOT, ctx.userId), 1, 'CNTG-26-0001-001', null, ctx.userId)
  const renamed = {
    name: 'Kode v2.xlsm',
    bytes: buildXlsx({
      'Kode Produk': [['Kode PPP', 'Nama produk'], ['MO', 'Max Oil'], ['PB', 'Probiomax'], ['MXC', 'MaxiCure']],
      'Kode Manufacturer': [['Kode M', 'Manufacturer'], [1, 'Imam/Sri Jaya'], [2, 'Agroboost/Cantiga']],
    }),
  }
  const review = await startImport(ctx, 'kode', renamed)
  assert.ok(review.problems.includes(`${PO_001}: label kardus sudah dicetak, produk tidak bisa diubah.`), review.problems.join(' | '))
})

test('impor yang mengubah qty PO yang baru disiapkan memberi catatan, lalu Ganti membuat PO Perlu review', async () => {
  const { cantiga, ctx } = await seeded()
  await markPrepared(cantiga, PO_001, PROBIOMAX_SNAPSHOT, ctx.userId)
  const review = await startImport(ctx, 'po', moreProbiomax())
  assert.deepEqual(review.problems, [])
  assert.deepEqual(review.merge?.conflicts[0]?.notes, ['Tanggal produksi sudah diisi admin. Bila diganti, PO menjadi Perlu review sampai BN dan ED disimpan ulang.'])
  await applyImport(ctx, 'po', review.id, { note: null, replace: [`${cantiga}:${PO_001}`] }, meta)
  const po = (await listPurchaseOrders(ctx, NOW)).find(item => item.number === PO_001)
  assert.equal(po?.status, 'Perlu review')
  assert.ok(po?.notes.includes('PO berubah di Bluecore: qty 375 menjadi 400. Simpan ulang tanggal produksi supaya memakai data baru.'))
})

test('label dicetak sesudah impor diperiksa: simpan impor itu ditolak', async () => {
  const { cantiga, ctx } = await seeded()
  const job = await markPrepared(cantiga, PO_001, PROBIOMAX_SNAPSHOT, ctx.userId)
  const review = await startImport(ctx, 'po', moreProbiomax())
  assert.deepEqual(review.problems, [])
  await markPrinted(job, 1, 'CNTG-26-0001-001', null, ctx.userId)
  await assert.rejects(applyImport(ctx, 'po', review.id, { note: null, replace: [`${cantiga}:${PO_001}`] }, meta), { message: lockMessage })
})
