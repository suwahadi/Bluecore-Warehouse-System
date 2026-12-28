import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq, sql } from 'drizzle-orm'
import { PUT as lotsRoute } from '@/app/api/v1/purchase-orders/[id]/lots/route'
import { POST as reprintRequestRoute } from '@/app/api/v1/purchase-orders/[id]/reprint-requests/route'
import { cartonBarcode14 } from '@/domain/po/barcode'
import type { LotInput } from '@/domain/po/lots'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { db } from '@/server/db/client'
import { auditEvents, cartonPrints, cartons, dataSourceActive, producers } from '@/server/db/schema'
import { listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { cancelPacking, openCarton } from '@/server/services/packing-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { decideReprint, requestReprint } from '@/server/services/reprint-service'
import { newId } from '@/server/security'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { CANTIGA_ORDERS, eanFile, kartonFile, kodeFile, masterPoFile, type SourceFile } from '../support/source-files'
import { signedIn, superadminWithStepUp } from './flows'
import { auditCount, call, createProducer, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000003', ip: '10.0.0.7', userAgent: 'integration-test' }
const NOW = new Date('2026-11-27T03:00:00.000Z')
const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]

const contextOf = async (cookie: string): Promise<AuthContext> => {
  const ctx = await loadSession(cookie)
  assert.ok(ctx)
  return ctx
}

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

const adminWithPo = async (options: { manufacturerNo?: number } = {}) => {
  const cantigaId = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2, ...options })
  const superadmin = await superadminWithStepUp('Superadmin Sumber')
  const superadminCtx = await contextOf(superadmin.cookie)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(superadminCtx, source, file)
  const adminAccount = await signedIn('admin', 'Admin Cantiga', cantigaId)
  const admin = await contextOf(adminAccount.cookie)
  const po = (await listPurchaseOrders(admin, NOW)).find(item => item.number === 'PO.001/CNTG/FLEXO/2026')
  assert.ok(po)
  return { admin, adminCookie: adminAccount.cookie, po, cantigaId, superadminCtx, args: [admin, po.id, ONE_BATCH, meta, NOW] as const }
}

test('Admin menyimpan satu BN untuk semua kardus dan salinan beku PO dibuat', async () => {
  const { admin, po } = await adminWithPo()
  await assert.rejects(
    saveLots(
      admin,
      po.id,
      [
        { producedOn: '2026-11-17', seq: 1, from: 1 },
        { producedOn: '2026-11-18', seq: 1, from: 13 },
      ],
      meta,
      NOW,
    ),
    /Satu PO satu BN. Isi satu tanggal produksi untuk semua kardus./,
  )
  const detail = await saveLots(admin, po.id, [{ producedOn: '2026-11-17', seq: 1, from: 1 }], meta, NOW)
  assert.deepEqual(
    detail.job?.lots.map(lot => [lot.bn, lot.from, lot.to]),
    [['PX/2/261117-01', 1, 25]],
  )
  assert.equal(detail.lockState, 'prepared')
  assert.equal(detail.status, 'Terlambat')
  assert.equal(await auditCount('po.lots_saved'), 1)
})

test('Superadmin ditolak FORBIDDEN, Admin produsen lain NOT_FOUND', async () => {
  const { po } = await adminWithPo()
  const superadmin = await signedIn('superadmin', 'Superadmin Batch')
  assert.equal(await errorCode(await call(lotsRoute, { method: 'PUT', cookie: superadmin.cookie, params: { id: po.id }, body: { lots: ONE_BATCH } })), 'FORBIDDEN')
  const otherAdmin = await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 }))
  assert.equal(await errorCode(await call(lotsRoute, { method: 'PUT', cookie: otherAdmin.cookie, params: { id: po.id }, body: { lots: ONE_BATCH } })), 'NOT_FOUND')
})

test('produsen tanpa nomor manufacturer tidak bisa disiapkan', async () => {
  const { args } = await adminWithPo({ manufacturerNo: undefined })
  await assert.rejects(saveLots(...args), /Kode manufacturer produsen belum ada./)
})

const count = async (table: typeof cartons | typeof cartonPrints): Promise<number> => (await db().select({ total: sql<number>`count(*)`.mapWith(Number) }).from(table))[0]?.total ?? 0

const adminWithLots = async () => {
  const setup = await adminWithPo()
  await saveLots(setup.admin, setup.po.id, ONE_BATCH, meta, NOW)
  await printBatchLabels(setup.admin, setup.po.id, { size: 'besar' }, meta, NOW)
  return setup
}

const adminWithOlderCartonCode = async () => {
  const setup = await adminWithLots()
  const olderJob = await markPrepared(setup.cantigaId, 'PO.1/CNTG/FLEXO/2026', { ...PROBIOMAX_SNAPSHOT, number: 'PO.1/CNTG/FLEXO/2026' }, setup.admin.userId)
  await markPrinted(olderJob, 1, 'CNTG-26-0001-001', null, setup.admin.userId)
  return setup
}

test('cetak kardus 1–3 membuat tiga kardus dan stiker dengan BARCODE KARDUS', async () => {
  const { admin, po } = await adminWithLots()
  const result = await printLabels(admin, po.id, { from: 1, to: 3 }, meta, NOW)
  assert.equal(result.message, '3 label dikirim ke dialog cetak.')
  assert.deepEqual(
    result.stickers.map(sticker => [sticker.code, sticker.barcode, sticker.qty, sticker.bn, sticker.ed, sticker.box, sticker.producerLabel]),
    [1, 2, 3].map(index => [`CNTG-26-0001-00${index}`, cartonBarcode14({ manufacturerNo: 2, serial: 1, issuedYear: '2026', batch: 1, index }), 15, 'PX/2/261117-01', '17/11/28', 'L', 'CANTIGA']),
  )
  assert.equal(result.detail.lockState, 'printed')
  assert.equal(await auditCount('po.labels_printed'), 1)
  await assert.rejects(printLabels(admin, po.id, { from: 1, to: 3 }, meta, NOW), /Pilih kardus yang dicetak./)
})

test('dua Admin mencetak rentang yang sama bersamaan: tiap kardus tercatat sekali', async () => {
  const { admin, po } = await adminWithLots()
  await Promise.allSettled([printLabels(admin, po.id, { from: 1, to: 3 }, meta, NOW), printLabels(admin, po.id, { from: 1, to: 3 }, meta, NOW)])
  assert.deepEqual([await count(cartons), await count(cartonPrints)], [3, 3])
})

test('cetak ulang tanpa pengajuan yang disetujui ditolak', async () => {
  const { admin, po } = await adminWithLots()
  const first = await printLabels(admin, po.id, { from: 1, to: 2 }, meta, NOW)
  await assert.rejects(printLabels(admin, po.id, { index: 1, requestId: newId() }, meta, NOW), /Kardus 1 sudah pernah dicetak. Ajukan cetak ulang ke Superadmin./)
  assert.deepEqual([first.stickers.length, await count(cartons), await count(cartonPrints)], [2, 2, 2])
})

test('kode kardus yang sudah dipakai PO lain digeser ke akhiran berikutnya, label tetap tercetak', async () => {
  const { admin, po } = await adminWithOlderCartonCode()
  const { stickers } = await printLabels(admin, po.id, { from: 1, to: 2 }, meta, NOW)
  assert.deepEqual(stickers.map(sticker => sticker.code), ['CNTG-26-0001-001-2', 'CNTG-26-0001-002-2'])
  assert.equal(await count(cartons), 3)
})

test('Admin produsen lain tidak bisa membuka atau mencetak PO ini', async () => {
  const { admin, po } = await adminWithLots()
  const run = await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  const other = await contextOf((await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 3 }))).cookie)
  await assert.rejects(purchaseOrderDetail(other, po.id, NOW), { code: 'NOT_FOUND' })
  await assert.rejects(printLabels(other, po.id, { from: 2, to: 2 }, meta, NOW), { code: 'NOT_FOUND' })
  assert.equal(await count(cartonPrints), 1)
})

test('cetak menunggu aktivasi sumber data yang sedang berjalan', async () => {
  const { admin, po } = await adminWithLots()
  let release = () => {}
  let lockTaken = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  const taken = new Promise<void>(resolve => {
    lockTaken = resolve
  })
  const activation = db().transaction(async tx => {
    await tx.select().from(dataSourceActive).for('update')
    lockTaken()
    await held
  })
  let printed = false
  try {
    await taken
    const print = printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW).then(() => {
      printed = true
    })
    await new Promise(resolve => setTimeout(resolve, 1000))
    assert.equal(printed, false)
    release()
    await print
    assert.equal(printed, true)
  } finally {
    release()
    await activation
  }
})

test('PO berubah sesudah BN dan ED disimpan: cetak ditolak', async () => {
  const { admin, po, superadminCtx } = await adminWithLots()
  await importAndApply(superadminCtx, 'po', masterPoFile(CANTIGA_ORDERS.map((order, index) => (index === 0 ? { ...order, qty: 400 } : order))))
  await assert.rejects(printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW), /PO berubah di Bluecore: qty 375 menjadi 400. Simpan ulang tanggal produksi supaya memakai data baru./)
})

test('kardus yang sudah dipacking tetap butuh pengajuan yang disetujui untuk dicetak ulang', async () => {
  const { admin, po } = await adminWithLots()
  await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  await db().update(cartons).set({ status: 'selesai' })
  await assert.rejects(printLabels(admin, po.id, { index: 1, requestId: newId() }, meta, NOW), { message: 'Kardus 1 sudah pernah dicetak. Ajukan cetak ulang ke Superadmin.' })
})

test('alasan cetak ulang tidak boleh berisi karakter kontrol', async () => {
  const { admin, adminCookie, po } = await adminWithLots()
  await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  assert.equal(await errorCode(await call(reprintRequestRoute, { method: 'POST', cookie: adminCookie, params: { id: po.id }, body: { kind: 'label', index: 1, reason: 'Stiker\u0007sobek' } })), 'VALIDATION_FAILED')
})

test('audit BN/ED, label batch, dan cetak memakai nomor PO sebagai target', async () => {
  const { admin, po } = await adminWithLots()
  await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  const events = await db().select({ action: auditEvents.action, targetId: auditEvents.targetId }).from(auditEvents)
  const poEvents = events.filter(event => event.action.startsWith('po.'))
  assert.deepEqual(poEvents.map(event => [event.action, event.targetId]), [
    ['po.lots_saved', 'PO.001/CNTG/FLEXO/2026'],
    ['po.batch_labels_printed', 'PO.001/CNTG/FLEXO/2026'],
    ['po.labels_printed', 'PO.001/CNTG/FLEXO/2026'],
  ])
})

test('cetak kardus memakai BARCODE KARDUS 14 digit dari nomor manufacturer produsen', async () => {
  const { admin, po } = await adminWithLots()
  const run = await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  assert.equal(run.stickers[0]?.barcode, cartonBarcode14({ manufacturerNo: 2, serial: 1, issuedYear: '2026', batch: 1, index: 1 }))
  const [stored] = await db().select({ barcode: cartonPrints.barcode }).from(cartonPrints)
  assert.equal(stored?.barcode, run.stickers[0]?.barcode)
})

test('nomor manufacturer dihapus sesudah BN disimpan: label tidak bisa dicetak', async () => {
  const { admin, po, cantigaId } = await adminWithLots()
  await db().update(producers).set({ manufacturerNo: null }).where(eq(producers.id, cantigaId))
  await assert.rejects(printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW), /Kode kardus belum bisa dibuat. Periksa produsen, nomor PO, tanggal terbit, dan BN./)
})

test('baris kardus di detail PO membawa BARCODE KARDUS yang dicetak', async () => {
  const { admin, po } = await adminWithLots()
  const run = await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  assert.equal(run.detail.job?.cartons[0]?.barcode, run.stickers[0]?.barcode)
  assert.equal(run.detail.job?.cartons[1]?.barcode, cartonBarcode14({ manufacturerNo: 2, serial: 1, issuedYear: '2026', batch: 1, index: 2 }))
})

test('label kardus bisa dicetak tanpa label batch, PO langsung Siap packing', async () => {
  const { args, admin, po } = await adminWithPo()
  await saveLots(...args)
  const run = await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  assert.equal(run.stickers.length, 1)
  assert.deepEqual(run.detail.batchLabels, [])
  assert.equal((await purchaseOrderDetail(admin, po.id, new Date('2026-11-18T03:00:00.000Z'))).status, 'Siap packing')
})

test('cetak label batch: satu stiker per pcs, PO Sedang diproduksi, cetak kedua perlu pengajuan', async () => {
  const { args, admin, po, superadminCtx } = await adminWithPo()
  await assert.rejects(printBatchLabels(admin, po.id, { size: 'besar' }, meta, NOW), { message: 'Isi tanggal produksi dulu. Label batch belum bisa dicetak.' })
  await saveLots(...args)
  await assert.rejects(printBatchLabels(superadminCtx, po.id, { size: 'besar' }, meta, NOW), { code: 'FORBIDDEN' })
  const printed = await printBatchLabels(admin, po.id, { size: 'besar' }, meta, NOW)
  assert.deepEqual([printed.bn, printed.ed, printed.count, printed.message], ['PX/2/261117-01', '17/11/28', 375, '375 stiker batch dikirim ke dialog cetak.'])
  assert.deepEqual(printed.detail.batchLabels.map(item => [item.by, item.size]), [['Admin Cantiga', 'besar']])
  assert.equal((await purchaseOrderDetail(admin, po.id, new Date('2026-11-18T03:00:00.000Z'))).status, 'Sedang diproduksi')
  await assert.rejects(printBatchLabels(admin, po.id, { size: 'kecil' }, meta, NOW), { message: 'Label batch PO ini sudah dicetak. Ajukan cetak ulang ke Superadmin.' })
  assert.equal(await auditCount('po.batch_labels_printed'), 1)
})

test('cetak label menyimpan berat 03B kardus penuh; cetak ulang memakai berat terkini', async () => {
  const { admin, po, superadminCtx } = await adminWithLots()
  const printed = await printLabels(admin, po.id, { from: 1, to: 2 }, meta, NOW)
  assert.deepEqual(printed.stickers.map(sticker => sticker.weightGrams), [12550, 12550])
  assert.deepEqual((await db().select({ weight: cartonPrints.weightGrams }).from(cartonPrints)).map(row => row.weight), [12550, 12550])
  await importAndApply(superadminCtx, 'karton', kartonFile({ gross: [12.8, 11.2] }))
  const asked = (await requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW)).reprints[0]
  assert.ok(asked)
  await decideReprint(superadminCtx, asked.id, { version: asked.version, approve: true, note: '' }, meta, NOW)
  const reprinted = await printLabels(admin, po.id, { index: 1, requestId: asked.id }, meta, NOW)
  assert.equal(reprinted.stickers[0]?.weightGrams, 12800)
  assert.equal((await purchaseOrderDetail(admin, po.id, NOW)).cartonWeightGrams, 12800)
})

test('label batch: lembar A3 tercatat; Tom & Jerry ditolak saat pengaturan mati', async () => {
  const { admin, po } = await adminWithPo()
  await saveLots(admin, po.id, ONE_BATCH, meta, NOW)
  await assert.rejects(printBatchLabels(admin, po.id, { size: 'kecil', sheet: 'tj' }, meta, NOW, false), { message: 'Lembar Tom & Jerry tidak aktif.' })
  await printBatchLabels(admin, po.id, { size: 'kecil' }, meta, NOW, false)
  assert.deepEqual((await purchaseOrderDetail(admin, po.id, NOW)).batchLabels.map(item => [item.sheet, item.size]), [['a3', 'kecil']])
})

test('label batch: Tom & Jerry tercatat bila pengaturannya menyala', async () => {
  const { admin, po } = await adminWithPo()
  await saveLots(admin, po.id, ONE_BATCH, meta, NOW)
  await printBatchLabels(admin, po.id, { size: 'besar', sheet: 'tj' }, meta, NOW, true)
  assert.deepEqual((await purchaseOrderDetail(admin, po.id, NOW)).batchLabels.map(item => item.sheet), ['tj'])
})
