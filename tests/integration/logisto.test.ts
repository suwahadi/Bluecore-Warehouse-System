import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { vendorOptions } from '@/app/po/po-form-logic'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { products, purchaseOrders } from '@/server/db/schema'
import { applyImport, productCodeView, startImport } from '@/server/services/data-source-service'
import { openCarton } from '@/server/services/packing-service'
import { checkPurchaseOrder, createPurchaseOrder, listPurchaseOrders, purchaseOrderDetail, purchaseOrderFormOptions, rejectPurchaseOrder, updatePurchaseOrder } from '@/server/services/po-service'
import { listProducers, updateProducer } from '@/server/services/producer-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import type { AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { logisto03bFile, logistoKodeFile, LOGISTO_PRODUCTS, MASTER_SHEET_PRODUCTS, masterSheetFile } from '../support/logisto'
import { contextOf, staffAt } from '../support/packing'
import { masterPoFile, type FixtureOrder, type SourceFile } from '../support/source-files'
import { signedIn, superadminWithStepUp } from './flows'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000018', ip: '10.0.0.18', userAgent: 'integration-test' }
const NOW = new Date('2027-01-05T03:00:00.000Z')
const CONFIRMED_AT = new Date()
const FISHBOND = '8991018001030'
const FISHBOND_LOGISTO = '8998018001039'

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
  return review
}

const vendors = async (options: { logistoNo?: number } = {}) => {
  const cantiga = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const logisto = await createProducer('LGST', 'Logisto', 'active', { manufacturerNo: options.logistoNo ?? 8 })
  const ctx = await contextOf((await superadminWithStepUp('Superadmin Logisto')).cookie)
  for (const [source, file] of [['kode', logistoKodeFile()], ['karton', logisto03bFile()], ['ean', masterSheetFile()]] as const) await importAndApply(ctx, source, file)
  return { cantiga, logisto, ctx }
}

const fishbondPo = (producerId: string, code: string, ean13: string) => ({ producerId, number: `PO.0001/${code}/FLEXO/2027`, issued: '2027-01-04', planned: '', deadline: '2027-01-11', ean13, qty: 351 })

const orderNo = (number: string, product: string, variant: string, sku?: string): FixtureOrder => ({ no: Number(number.slice(3, 7)), number, deadline: 46400, product, variant, qty: 351, ...(sku ? { sku } : {}) })

const stored = async () => new Map((await db().select().from(purchaseOrders)).map(row => [row.number, [row.ean13, row.productCode, row.perBox, row.box, row.issues]]))

test('Sheet Master EAN-13: 162 produk dari tab BARCODE dengan peringatan Magalarva', async () => {
  const ctx = await contextOf((await superadminWithStepUp('Superadmin Sheet')).cookie)
  await importAndApply(ctx, 'kode', logistoKodeFile())
  const review = await startImport(ctx, 'ean', masterSheetFile())
  assert.deepEqual([review.problems, review.rowCount], [[], MASTER_SHEET_PRODUCTS])
  assert.ok(review.warnings.some(warning => warning.includes('Magalarva berkode "899-6-036-Cek"')), review.warnings.join(' | '))
  await applyImport(ctx, 'ean', review.id, { note: null }, meta)
  assert.equal((await db().select().from(products)).length, MASTER_SHEET_PRODUCTS)
  assert.deepEqual((await db().select().from(products).where(eq(products.code, 'FB'))).map(row => row.ean13).sort(), [FISHBOND, FISHBOND_LOGISTO])
})

test('Buat PO: 39 produk Logisto masing-masing sekali, Kohiro Ikan Hias Kecil di Cantiga', async () => {
  const { cantiga, logisto, ctx } = await vendors()
  const options = await purchaseOrderFormOptions(ctx, NOW)
  assert.equal(options.suggestions[logisto], 'PO.0001/LGST/FLEXO/2027')
  const forLogisto = vendorOptions(options, logisto, null)
  for (const product of LOGISTO_PRODUCTS) {
    assert.deepEqual(forLogisto.filter(option => option.name === product.name && option.size === product.size).map(option => [option.ean13, option.disabledReason]), [[product.ean13, null]])
  }
  const forCantiga = vendorOptions(options, cantiga, null)
  assert.equal(forCantiga.some(option => option.ean13.startsWith('8998')), false)
  assert.deepEqual(new Map(forCantiga.filter(option => option.code === 'KIHK').map(option => [option.size, option.perBox])), new Map([['100 ml', 90], ['1000 ml', 15], ['250 ml', 24], ['500 ml', 15]]))
})

test('Buat PO menolak barcode vendor lain dan menyimpan isi kardus vendor sendiri', async () => {
  const { cantiga, logisto, ctx } = await vendors()
  assert.deepEqual((await checkPurchaseOrder(ctx, fishbondPo(cantiga, 'CNTG', FISHBOND_LOGISTO), null, NOW)).problems, ['Pilih produk.'])
  assert.deepEqual((await checkPurchaseOrder(ctx, fishbondPo(logisto, 'LGST', FISHBOND), null, NOW)).problems, ['Pilih produk.'])
  const check = await checkPurchaseOrder(ctx, fishbondPo(logisto, 'LGST', FISHBOND_LOGISTO), null, NOW)
  assert.deepEqual([check.problems, check.rows.find(([label]) => label === 'Qty')?.[1]], [[], '351 pcs · 3 kardus Logisto'])
  await createPurchaseOrder(ctx, fishbondPo(logisto, 'LGST', FISHBOND_LOGISTO), null, meta, CONFIRMED_AT)
  await createPurchaseOrder(ctx, fishbondPo(cantiga, 'CNTG', FISHBOND), null, meta, CONFIRMED_AT)
  assert.deepEqual(await stored(), new Map([
    ['PO.0001/LGST/FLEXO/2027', [FISHBOND_LOGISTO, 'FB', 117, 'Kardus Logisto', []]],
    ['PO.0001/CNTG/FLEXO/2027', [FISHBOND, 'FB', 270, 'Kardus L', []]],
  ]))
})

test('impor Master PO: tab Logisto dikenali, SKU GM.25ML benar per vendor, barcode tertulis dipakai apa adanya', async () => {
  const { ctx } = await vendors()
  const file = masterPoFile([orderNo('PO.0001/CNTG/FLEXO/2027', 'GreenMed botol', '25 ml', 'GM.25ML'), orderNo('PO.0002/CNTG/FLEXO/2027', 'FishBond', '10 gr')], 'MASTER PO.xlsx', {
    'PO Logisto': [orderNo('PO.0001/LGST/FLEXO/2027', 'GreenMed botol', '25 ml', 'GM.25ML'), orderNo('PO.0002/LGST/FLEXO/2027', 'FishBond', '10 gr'), orderNo('PO.0003/LGST/FLEXO/2027', 'FishBond', '10 gr', FISHBOND)],
  })
  const review = await importAndApply(ctx, 'po', file)
  assert.deepEqual(review.tabs?.read.map(tab => [tab.name, tab.orders]), [['PO Cantiga', 2], ['PO Logisto', 3]])
  assert.deepEqual(await stored(), new Map([
    ['PO.0001/CNTG/FLEXO/2027', ['8992054002531', 'GM', 270, 'Kardus L', []]],
    ['PO.0002/CNTG/FLEXO/2027', [FISHBOND, 'FB', 270, 'Kardus L', []]],
    ['PO.0001/LGST/FLEXO/2027', ['8998054002533', 'GM', 117, 'Kardus Logisto', []]],
    ['PO.0002/LGST/FLEXO/2027', [FISHBOND_LOGISTO, 'FB', 117, 'Kardus Logisto', []]],
    ['PO.0003/LGST/FLEXO/2027', [FISHBOND, 'FB', 117, 'Kardus Logisto', []]],
  ]))
  const written = (await listPurchaseOrders(ctx, NOW)).find(item => item.number === 'PO.0003/LGST/FLEXO/2027')
  assert.ok(written)
  const detail = await purchaseOrderDetail(ctx, written.id, NOW)
  const edited = await updatePurchaseOrder(ctx, written.id, { ...fishbondPo(detail.producer.id, 'LGST', FISHBOND), number: written.number, issued: detail.issued, deadline: '2027-02-01', issue: 1 }, 'Deadline mundur', meta, CONFIRMED_AT)
  assert.deepEqual([edited.ean13, edited.deadline, edited.perBox], [FISHBOND, '2027-02-01', 117])
})

test('impor ulang 03B: isi kardus Logisto tetap, isi vendor lain ikut 03B', async () => {
  const { cantiga, logisto, ctx } = await vendors()
  await createPurchaseOrder(ctx, fishbondPo(logisto, 'LGST', FISHBOND_LOGISTO), null, meta, CONFIRMED_AT)
  await createPurchaseOrder(ctx, fishbondPo(cantiga, 'CNTG', FISHBOND), null, meta, CONFIRMED_AT)
  await importAndApply(ctx, 'karton', logisto03bFile({ fliptop: 260 }))
  const after = await stored()
  assert.deepEqual([after.get('PO.0001/LGST/FLEXO/2027')?.[2], after.get('PO.0001/CNTG/FLEXO/2027')?.[2]], [117, 260])
})

test('BN, barcode kardus, label, dan packing PO Logisto', async () => {
  const { cantiga, logisto, ctx } = await vendors()
  await createPurchaseOrder(ctx, fishbondPo(logisto, 'LGST', FISHBOND_LOGISTO), null, meta, CONFIRMED_AT)
  await createPurchaseOrder(ctx, { ...fishbondPo(cantiga, 'CNTG', '8992064010021'), qty: 180 }, null, meta, CONFIRMED_AT)
  const adminOf = async (producerId: string, name: string) => contextOf((await signedIn('admin', name, producerId)).cookie)
  const [logistoAdmin, cantigaAdmin] = [await adminOf(logisto, 'Admin Logisto'), await adminOf(cantiga, 'Admin Cantiga')]
  const [logistoPo] = await listPurchaseOrders(logistoAdmin, NOW)
  const [cantigaPo] = await listPurchaseOrders(cantigaAdmin, NOW)
  assert.ok(logistoPo && cantigaPo)
  const lots = [{ producedOn: '2027-01-05', seq: 1, from: 1 }]
  assert.equal((await saveLots(logistoAdmin, logistoPo.id, lots, meta, NOW)).job?.lots[0]?.bn, 'FB/8/270105-01')
  assert.equal((await saveLots(cantigaAdmin, cantigaPo.id, lots, meta, NOW)).job?.lots[0]?.bn, 'KIHK/2/270105-01')
  await printBatchLabels(logistoAdmin, logistoPo.id, { size: 'besar' }, meta, NOW)
  const { stickers } = await printLabels(logistoAdmin, logistoPo.id, { from: 1, to: 1 }, meta, NOW)
  assert.deepEqual([stickers[0]?.box, stickers[0]?.qty, stickers[0]?.ean13, stickers[0]?.barcode?.slice(0, 2), stickers[0]?.weightGrams], ['Logisto', 117, FISHBOND_LOGISTO, '18', null])
  const staff = await staffAt(logisto, 'Staf Logisto', 'LG-01')
  const opened = await openCarton(staff.ctx, { text: stickers[0]?.barcode ?? '' }, meta, NOW)
  assert.deepEqual([opened.carton.ean13, opened.carton.qty, opened.carton.box], [FISHBOND_LOGISTO, 117, 'Kardus Logisto'])
})

test('Reject PO Logisto memakai produk dan isi kardus Logisto', async () => {
  const { logisto, ctx } = await vendors()
  await createPurchaseOrder(ctx, fishbondPo(logisto, 'LGST', FISHBOND_LOGISTO), null, meta, CONFIRMED_AT)
  const [po] = await listPurchaseOrders(ctx, NOW)
  assert.ok(po)
  const input = { reason: 'Botol bocor', issued: '2027-01-05', deadline: '2027-01-20', product: { ean13: '8998052001552', qty: 270 }, issue: 1 }
  const rejected = await rejectPurchaseOrder(ctx, po.id, input, meta, CONFIRMED_AT)
  assert.deepEqual([rejected.ean13, rejected.perBox, rejected.box, rejected.issue], ['8998052001552', 135, 'Kardus Logisto', 2])
})

test('Kode Produk: Essen 15 ml Logisto tidak Perlu review karena isi kardusnya dari daftar Logisto', async () => {
  await vendors()
  const { items } = await productCodeView()
  const reasonsOf = (ean13: string) => items.find(item => item.ean13 === ean13)?.reasons
  assert.deepEqual([reasonsOf('8998052001552'), reasonsOf('8998052003051'), reasonsOf('8992039002556')], [[], [], ['Isi per kardus belum ada di 03B']])
})

test('nomor manufacturer yang dibetulkan menjadi 8 langsung mengubah barcode dan isi kardus PO Logisto', async () => {
  const { logisto, ctx } = await vendors({ logistoNo: 7 })
  await importAndApply(ctx, 'po', masterPoFile([orderNo('PO.0002/CNTG/FLEXO/2027', 'FishBond', '10 gr')], 'MASTER PO.xlsx', { 'PO Logisto': [orderNo('PO.0002/LGST/FLEXO/2027', 'FishBond', '10 gr')] }))
  assert.deepEqual((await stored()).get('PO.0002/LGST/FLEXO/2027')?.slice(0, 3), [FISHBOND, 'FB', 270])
  const producer = (await listProducers()).find(item => item.id === logisto)
  assert.ok(producer)
  await updateProducer(ctx, logisto, { version: producer.version, manufacturerNo: 8 }, meta, CONFIRMED_AT)
  assert.deepEqual((await stored()).get('PO.0002/LGST/FLEXO/2027')?.slice(0, 4), [FISHBOND_LOGISTO, 'FB', 117, 'Kardus Logisto'])
  assert.deepEqual((await stored()).get('PO.0002/CNTG/FLEXO/2027')?.slice(0, 3), [FISHBOND, 'FB', 270])
})
