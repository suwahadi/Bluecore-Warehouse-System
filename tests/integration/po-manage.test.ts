import { test } from 'node:test'
import assert from 'node:assert/strict'
import { POST as createRoute } from '@/app/api/v1/purchase-orders/route'
import type { PoInput } from '@/domain/po/order-form'
import type { SourceKind } from '@/domain/sources/versions'
import { eq } from 'drizzle-orm'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents, batchLabelPrints, reprintRequests } from '@/server/db/schema'
import { newId } from '@/server/security'
import { applyImport, listVersions, restoreVersion, startImport } from '@/server/services/data-source-service'
import { checkPurchaseOrder, createPurchaseOrder, deletePurchaseOrder, listPurchaseOrders, purchaseOrderDetail, purchaseOrderFormOptions, updatePurchaseOrder } from '@/server/services/po-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { CANTIGA_ORDERS, eanFile, kartonFile, kodeFile, masterPoFile, type SourceFile } from '../support/source-files'
import { buildXlsx } from '../support/xlsx'
import { signedIn, superadminWithStepUp } from './flows'
import { auditCount, call, createProducer, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000005', ip: '10.0.0.9', userAgent: 'integration-test' }
const NOW = new Date('2026-11-18T03:00:00.000Z')

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

const eanWithExtra = (): SourceFile => ({
  name: 'Master EAN-13 v2.xlsx',
  bytes: buildXlsx({
    'ALL BARCODE': [
      [null, 'No', 'Brand', 'Manufacture', 'Category', 'Nama Product', 'Size', 'Kode (Negara)', 'KODE BARCODE'],
      [null, 1, 'Bluecore', 'Cantiga', 'Supplemen', 'Probiomax', '500 ml', 899, '899-2-005-0500-2'],
      [null, 2, 'Bluecore', 'Sri Jaya', 'Supplemen', 'Max Oil ', '100 ml', 899, '899-1-001-0100-1'],
      [null, 3, 'Bluecore', 'Cantiga', 'Supplemen', 'Probiomax', '250 ml', 899, '899200502500'],
    ],
  }),
})

const seeded = async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const superadmin = await superadminWithStepUp('Superadmin Kelola PO')
  const ctx = await loadSession(superadmin.cookie)
  assert.ok(ctx)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(ctx, source, file)
  return { cantiga, ctx, superadmin }
}

const newPo = (cantiga: string, overrides: Partial<PoInput> = {}): PoInput => ({
  producerId: cantiga,
  number: 'PO.003/CNTG/FLEXO/2026',
  issued: '2026-11-17',
  planned: '',
  deadline: '2026-11-30',
  ean13: PROBIOMAX_SNAPSHOT.ean13 ?? '',
  qty: 30,
  ...overrides,
})

const editOf = (overrides: Partial<PoInput>, cantiga: string): PoInput => newPo(cantiga, { number: 'PO.001/CNTG/FLEXO/2026', qty: 375, deadline: '2026-11-20', ...overrides })

const findPo = async (ctx: AuthContext, number: string) => (await listPurchaseOrders(ctx, NOW)).find(po => po.number === number)

test('Buat PO tanpa konfirmasi password ditolak, dengan password menjadi versi Master PO baru', async () => {
  const { cantiga, ctx } = await seeded()
  const other = await signedIn('superadmin', 'Superadmin Tanpa Konfirmasi')
  assert.equal(await errorCode(await call(createRoute, { method: 'POST', cookie: other.cookie, body: newPo(cantiga) })), 'STEP_UP_REQUIRED')
  const created = await createPurchaseOrder(ctx, newPo(cantiga), null, meta, NOW)
  assert.deepEqual([created.number, created.origin], ['PO.003/CNTG/FLEXO/2026', 'aplikasi'])
  const [latest] = await listVersions('po')
  assert.deepEqual([latest?.origin, latest?.label], ['aplikasi', 'Buat PO.003/CNTG/FLEXO/2026'])
  assert.equal(await auditCount('po.created'), 1)
})

test('Ubah PO tercetak: qty dikunci, deadline tetap bisa diubah', async () => {
  const { cantiga, ctx } = await seeded()
  await markPrinted(await markPrepared(cantiga, PROBIOMAX_SNAPSHOT.number, PROBIOMAX_SNAPSHOT, ctx.userId), 1, 'CNTG-26-0001-001', null, ctx.userId)
  const po = await findPo(ctx, 'PO.001/CNTG/FLEXO/2026')
  assert.ok(po)
  await assert.rejects(updatePurchaseOrder(ctx, po.id, editOf({ qty: 400 }, cantiga), 'Ganti qty', meta, NOW), /Label kardus sudah dicetak: hanya deadline dan rencana terbit yang bisa diubah./)
  await updatePurchaseOrder(ctx, po.id, editOf({ deadline: '2026-12-05' }, cantiga), 'Deadline mundur', meta, NOW)
  assert.equal((await findPo(ctx, 'PO.001/CNTG/FLEXO/2026'))?.deadline, '2026-12-05')
  assert.equal((await listVersions('po'))[0]?.label, 'Ubah PO.001/CNTG/FLEXO/2026')
})

test('Hapus PO: tercetak ditolak, yang baru disiapkan muncul lagi setelah versi dipulihkan', async () => {
  const { cantiga, ctx } = await seeded()
  const printedJob = await markPrepared(cantiga, PROBIOMAX_SNAPSHOT.number, PROBIOMAX_SNAPSHOT, ctx.userId)
  await markPrinted(printedJob, 1, 'CNTG-26-0001-001', null, ctx.userId)
  const printed = await findPo(ctx, 'PO.001/CNTG/FLEXO/2026')
  assert.ok(printed)
  await assert.rejects(deletePurchaseOrder(ctx, printed.id, 'Batal kirim', meta, NOW), /Label kardus PO ini sudah dicetak. PO tidak bisa dihapus./)
  const prepared = await findPo(ctx, 'PO.002/CNTG/FLEXO/2026')
  assert.ok(prepared)
  await markPrepared(cantiga, prepared.number, { ...PROBIOMAX_SNAPSHOT, number: prepared.number, product: prepared.product, variant: prepared.variant, ean13: prepared.ean13, code: prepared.code, qty: prepared.qty, perBox: prepared.perBox, box: prepared.box }, ctx.userId)
  const before = (await listVersions('po'))[0]?.n ?? 0
  await deletePurchaseOrder(ctx, prepared.id, 'PO batal', meta, NOW)
  assert.equal(await findPo(ctx, 'PO.002/CNTG/FLEXO/2026'), undefined)
  await restoreVersion(ctx, 'po', before, null, meta, NOW)
  const restored = await findPo(ctx, 'PO.002/CNTG/FLEXO/2026')
  assert.ok(restored)
  assert.equal((await purchaseOrderDetail(ctx, restored.id, NOW)).lockState, 'prepared')
})

test('daftar produk formulir: produk tanpa baris 03B tampil nonaktif dengan alasannya', async () => {
  const { ctx } = await seeded()
  await importAndApply(ctx, 'ean', eanWithExtra())
  const options = await purchaseOrderFormOptions(ctx)
  assert.equal(options.products.find(product => product.size === '250 ml')?.disabledReason, 'Isi per kardus Probiomax 250 ml belum ada di Standar Kardus 03B.')
  assert.equal(options.products.find(product => product.size === '500 ml')?.disabledReason, null)
  assert.equal(options.suggestions[options.producers[0]?.id ?? ''], 'PO.003/CNTG/FLEXO/2026')
})

test('dua Buat PO bersamaan sama-sama tersimpan', async () => {
  const { cantiga, ctx } = await seeded()
  const results = await Promise.allSettled([
    createPurchaseOrder(ctx, newPo(cantiga, { number: 'PO.003/CNTG/FLEXO/2026' }), null, meta, NOW),
    createPurchaseOrder(ctx, newPo(cantiga, { number: 'PO.004/CNTG/FLEXO/2026' }), null, meta, NOW),
  ])
  assert.deepEqual(
    results.map(result => (result.status === 'fulfilled' ? 'ok' : String(result.reason))),
    ['ok', 'ok'],
  )
  assert.ok((await findPo(ctx, 'PO.003/CNTG/FLEXO/2026')) && (await findPo(ctx, 'PO.004/CNTG/FLEXO/2026')))
})

test('nomor PO yang menghasilkan kode kardus sama ditolak di Buat PO dan impor', async () => {
  const { cantiga, ctx } = await seeded()
  const clash = 'Nomor PO.001/CNTG/FLEXO/2026 dan PO.1/CNTG/FLEXO/2026 menghasilkan kode kardus yang sama'
  const input = newPo(cantiga, { number: 'PO.1/CNTG/FLEXO/2026' })
  assert.deepEqual((await checkPurchaseOrder(ctx, input, null, NOW)).problems, [clash])
  await assert.rejects(createPurchaseOrder(ctx, input, null, meta, NOW), { message: clash })
  const review = await startImport(ctx, 'po', masterPoFile([...CANTIGA_ORDERS, { ...CANTIGA_ORDERS[0]!, no: 3, number: 'PO.1/CNTG/FLEXO/2026' }]))
  assert.ok(review.problems.includes(clash), review.problems.join(' | '))
})

test('PO yang dihapus lalu dibuat lagi tidak memakai BN/ED lamanya', async () => {
  const { cantiga, ctx } = await seeded()
  const created = await createPurchaseOrder(ctx, newPo(cantiga), null, meta, NOW)
  await markPrepared(cantiga, created.number, { ...PROBIOMAX_SNAPSHOT, number: created.number, qty: 30 }, ctx.userId)
  await deletePurchaseOrder(ctx, created.id, 'uji hapus', meta, NOW)
  const check = await checkPurchaseOrder(ctx, newPo(cantiga), null, NOW)
  assert.ok(check.warnings.includes('Tanggal produksi lama untuk nomor ini (dari PO yang dihapus) tidak dipakai. Admin produsen mengisi ulang BN dan ED.'), check.warnings.join(' | '))
  const again = await createPurchaseOrder(ctx, newPo(cantiga), null, meta, NOW)
  assert.equal((await purchaseOrderDetail(ctx, again.id, NOW)).job, null)
})

test('PO yang dihapus sesudah label batch dicetak bisa dibuat lagi tanpa BN/ED dan catatan batch lamanya', async () => {
  const { cantiga, ctx } = await seeded()
  const created = await createPurchaseOrder(ctx, newPo(cantiga), null, meta, NOW)
  const jobId = await markPrepared(cantiga, created.number, { ...PROBIOMAX_SNAPSHOT, number: created.number, qty: 30 }, ctx.userId)
  await db().insert(batchLabelPrints).values({ id: newId(), jobId, size: 'besar', printedAt: NOW, printedBy: ctx.userId, reprintRequestId: null })
  await db().insert(reprintRequests).values({ id: newId(), producerId: cantiga, jobId, kind: 'batch', cartonIndex: null, label: `Label batch ${created.number}`, reason: 'stiker rusak', requestedBy: ctx.userId, requestedAt: NOW })
  await deletePurchaseOrder(ctx, created.id, 'uji hapus', meta, NOW)
  const again = await createPurchaseOrder(ctx, newPo(cantiga), null, meta, NOW)
  assert.equal((await purchaseOrderDetail(ctx, again.id, NOW)).job, null)
  assert.deepEqual([(await db().select().from(batchLabelPrints)).length, (await db().select().from(reprintRequests)).length], [0, 0])
})

test('audit PO memuat nomor PO, nomor versi, dan ringkasan perubahan', async () => {
  const { cantiga, ctx } = await seeded()
  const created = await createPurchaseOrder(ctx, newPo(cantiga), null, meta, NOW)
  const [event] = await db().select({ targetId: auditEvents.targetId, after: auditEvents.after }).from(auditEvents).where(eq(auditEvents.action, 'po.created'))
  const after = event?.after as { number?: string; n?: number; summary?: string } | undefined
  assert.deepEqual([event?.targetId, after?.number, typeof after?.n, after?.summary], [created.number, created.number, 'number', '1 baru, 0 berubah, 0 hilang'])
})
