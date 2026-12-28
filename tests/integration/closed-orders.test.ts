import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import type { PoInput } from '@/domain/po/order-form'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents } from '@/server/db/schema'
import { applyImport, listVersions, restorePreview, restoreVersion, startImport } from '@/server/services/data-source-service'
import { openCarton } from '@/server/services/packing-service'
import { checkPurchaseOrder, createPurchaseOrder, deletePurchaseOrder, listPurchaseOrders, purchaseOrderDetail, purchaseOrderFormOptions } from '@/server/services/po-service'
import type { AuthContext } from '@/server/sessions'
import { closuresOf, jobActivity, jobIdOf, recordReject } from '../support/issues'
import { PACKING_NOW as NOW, packingSetup } from '../support/packing'
import { CANTIGA_ORDERS, masterPoFile, type FixtureOrder } from '../support/source-files'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000044', ip: '10.0.0.44', userAgent: 'integration-test' }

const FIRST = CANTIGA_ORDERS[0]!
const SECOND = CANTIGA_ORDERS[1]!

const poNamed = async (ctx: AuthContext, number: string) => (await listPurchaseOrders(ctx, NOW)).find(item => item.number === number)

const numbersOf = async (ctx: AuthContext) => (await listPurchaseOrders(ctx, NOW)).map(item => item.number)

const latestVersion = async (): Promise<number> => (await listVersions('po'))[0]?.n ?? 0

const deletedSetup = async () => {
  const setup = await packingSetup()
  const jobId = await jobIdOf(setup.po.number)
  const version = await latestVersion()
  await deletePurchaseOrder(setup.superadminCtx, setup.po.id, { reason: 'salah unggah' }, meta, NOW)
  return { ...setup, jobId, version }
}

const importFile = async (ctx: AuthContext, orders: FixtureOrder[], includeDeleted: boolean) => {
  const review = await startImport(ctx, 'po', masterPoFile(orders))
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, 'po', review.id, { note: null, includeDeleted }, meta)
  return review
}

const poInput = (producerId: string, overrides: Partial<PoInput> = {}): PoInput => ({ producerId, number: 'PO.1/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-11-30', ean13: '8992005050024', qty: 375, ...overrides })

test('impor file yang sama setelah Hapus tidak menambahkannya, kecuali diminta; pekerjaan dan stikernya hidup lagi', async () => {
  const { superadminCtx, admin, staff, po, printed, jobId } = await deletedSetup()
  const review = await startImport(superadminCtx, 'po', masterPoFile())
  assert.deepEqual([review.merge?.deleted, review.merge?.same, review.totals.added], [[po.number], 1, 0])
  await assert.rejects(applyImport(superadminCtx, 'po', review.id, { note: null }, meta), { message: 'Tidak ada PO baru atau perubahan yang dipilih.' })
  assert.deepEqual(await numbersOf(superadminCtx), [SECOND.number])
  await applyImport(superadminCtx, 'po', review.id, { note: null, includeDeleted: true }, meta)
  const again = await poNamed(superadminCtx, po.number)
  assert.ok(again)
  assert.equal(await jobActivity(jobId), true)
  assert.equal((await purchaseOrderDetail(admin, again.id, NOW)).lockState, 'printed')
  assert.notEqual((await closuresOf(po.number))[0]?.restoredAt, null)
  assert.equal((await openCarton(staff, { text: printed[1]!.barcode! }, meta, NOW)).carton.index, 2)
  const [event] = await db().select({ after: auditEvents.after }).from(auditEvents).where(eq(auditEvents.action, 'data_source.imported')).orderBy(auditEvents.occurredAt).then(rows => rows.slice(-1))
  assert.deepEqual((event?.after as { readdedNumbers?: string[] }).readdedNumbers, [po.number])
})

test('impor dengan qty berbeda setelah Hapus: PO kembali kosong dan stiker lama tetap ditolak', async () => {
  const { superadminCtx, admin, staff, po, printed, jobId } = await deletedSetup()
  await importFile(superadminCtx, [{ ...FIRST, qty: 390 }], true)
  const again = await poNamed(superadminCtx, po.number)
  assert.ok(again)
  assert.deepEqual([again.qty, (await purchaseOrderDetail(admin, again.id, NOW)).job, await jobActivity(jobId)], [390, null, null])
  await assert.rejects(openCarton(staff, { text: printed[0]!.barcode! }, meta, NOW))
})

test('pulihkan versi lama setelah Hapus: daftarnya tampil dan bawaannya tidak memuat PO itu', async () => {
  const { superadminCtx, cantigaId, po, jobId, version } = await deletedSetup()
  const unchanged = await restorePreview('po', version, false)
  assert.deepEqual([unchanged.deleted, unchanged.problems], [[po.number], ['Isinya sama dengan versi yang sekarang dipakai.']])
  await createPurchaseOrder(superadminCtx, poInput(cantigaId, { number: 'PO.003/CNTG/FLEXO/2026', qty: 30 }), null, meta, NOW)
  const included = await restorePreview('po', version, true)
  assert.deepEqual([included.deleted, included.problems, included.totals], [[po.number], [], { added: 1, changed: 0, removed: 1 }])
  await restoreVersion(superadminCtx, 'po', version, { note: null, includeDeleted: false }, meta)
  assert.deepEqual(await numbersOf(superadminCtx), [SECOND.number])
  await restoreVersion(superadminCtx, 'po', version, { note: null, includeDeleted: true }, meta)
  assert.deepEqual(await numbersOf(superadminCtx), [FIRST.number, SECOND.number])
  assert.equal(await jobActivity(jobId), true)
})

test('Buat PO dengan nomor yang pernah dihapus memakai nomor tersimpan dan memberi tahu lebih dulu', async () => {
  const { superadminCtx, cantigaId, admin, po, jobId } = await deletedSetup()
  const same = await checkPurchaseOrder(superadminCtx, poInput(cantigaId), null, NOW)
  assert.ok(same.warnings.includes('PO ini pernah dihapus. Tanggal produksi, label, dan kardusnya dipakai lagi karena datanya masih sama.'), same.warnings.join(' | '))
  const other = await checkPurchaseOrder(superadminCtx, poInput(cantigaId, { qty: 390 }), null, NOW)
  assert.ok(other.warnings.includes('PO ini pernah dihapus dengan data berbeda. PO dimulai kosong dan label lamanya tetap ditolak.'), other.warnings.join(' | '))
  assert.equal((await purchaseOrderFormOptions(superadminCtx, NOW)).suggestions[cantigaId], 'PO.003/CNTG/FLEXO/2026')
  const created = await createPurchaseOrder(superadminCtx, poInput(cantigaId), null, meta, NOW)
  assert.deepEqual([created.number, await jobActivity(jobId), (await purchaseOrderDetail(admin, created.id, NOW)).lockState], [po.number, true, 'printed'])
})

test('Buat PO menolak nomor yang sudah ada dengan jumlah nol berbeda', async () => {
  const { superadminCtx, cantigaId } = await packingSetup()
  const check = await checkPurchaseOrder(superadminCtx, poInput(cantigaId, { number: 'PO.0001/CNTG/FLEXO/2026' }), null, NOW)
  assert.deepEqual(check.problems, ['PO.0001/CNTG/FLEXO/2026 sudah ada untuk Cantiga sebagai PO.001/CNTG/FLEXO/2026.'])
})

test('file dengan PO lebih dari 999 kardus diberi peringatan', async () => {
  const { superadminCtx } = await packingSetup()
  const review = await startImport(superadminCtx, 'po', masterPoFile([...CANTIGA_ORDERS, { ...FIRST, no: 3, number: 'PO.010/CNTG/FLEXO/2026', qty: 15_000 }]))
  assert.ok(review.warnings.includes('1 PO lebih dari 999 kardus: PO.010/CNTG/FLEXO/2026. Pecah menjadi beberapa PO.'), review.warnings.join(' | '))
})

test('file lama tidak menimpa PO yang pernah di-reject, dan versi lama tidak menghilangkannya', async () => {
  const { superadminCtx, cantigaId } = await packingSetup()
  const version = await latestVersion()
  const created = await createPurchaseOrder(superadminCtx, poInput(cantigaId, { number: 'PO.003/CNTG/FLEXO/2026', qty: 30 }), null, meta, NOW)
  await recordReject(created.id, superadminCtx.userId)
  const review = await importFile(superadminCtx, [...CANTIGA_ORDERS, { ...FIRST, no: 3, number: created.number, qty: 45 }, { ...FIRST, no: 4, number: 'PO.004/CNTG/FLEXO/2026' }], false)
  assert.deepEqual(review.merge?.conflicts, [])
  assert.ok(review.warnings.includes('1 PO pernah di-reject. Data dari file tidak dipakai.'), review.warnings.join(' | '))
  assert.deepEqual([(await poNamed(superadminCtx, created.number))?.qty, (await poNamed(superadminCtx, created.number))?.issue], [30, 2])
  await restoreVersion(superadminCtx, 'po', version, { note: null, includeDeleted: false }, meta)
  assert.deepEqual(await numbersOf(superadminCtx), [FIRST.number, SECOND.number, created.number])
})

test('PO yang di-reject lalu dihapus kembali dengan data terakhirnya dan hitungan terbitan diteruskan', async () => {
  const { superadminCtx, cantigaId } = await packingSetup()
  const created = await createPurchaseOrder(superadminCtx, poInput(cantigaId, { number: 'PO.003/CNTG/FLEXO/2026', qty: 30 }), null, meta, NOW)
  await recordReject(created.id, superadminCtx.userId)
  await createPurchaseOrder(superadminCtx, poInput(cantigaId, { number: 'PO.004/CNTG/FLEXO/2026', qty: 30 }), null, meta, NOW)
  await deletePurchaseOrder(superadminCtx, created.id, { reason: 'salah unggah' }, meta, NOW)
  await importFile(superadminCtx, [{ ...FIRST, no: 3, number: created.number, qty: 45 }], true)
  const again = await poNamed(superadminCtx, created.number)
  assert.deepEqual([again?.qty, again?.issue], [30, 2])
})
