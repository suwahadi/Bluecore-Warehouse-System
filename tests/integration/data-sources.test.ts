import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asc, eq, sql } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { cartonStandards, dataImports, dataSourceActive, dataSourceVersions, producers, productCodes, purchaseOrders } from '@/server/db/schema'
import { applyImport, listSources, productCodeView, restorePreview, restoreVersion, startImport } from '@/server/services/data-source-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { CANTIGA_ORDERS, eanFile, kartonFile, kodeFile, masterPoFile, PRICE, type SourceFile } from '../support/source-files'
import { replaceableKeys } from '../support/imports'
import { buildXlsx } from '../support/xlsx'
import { signedIn, superadminWithStepUp } from './flows'
import { auditCount, createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000001', ip: '10.0.0.5', userAgent: 'integration-test' }

const superadmin = async (): Promise<AuthContext> => {
  const account = await superadminWithStepUp('Superadmin Data')
  const ctx = await loadSession(account.cookie)
  assert.ok(ctx)
  return ctx
}

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  return applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

const purchaseOrderCount = async (): Promise<number> => {
  const [row] = await db().select({ total: sql<number>`count(*)`.mapWith(Number) }).from(purchaseOrders)
  return row?.total ?? 0
}

test('urutan impor bebas: EAN-13 dulu lalu Kode Produk tetap menghasilkan kode', async () => {
  const ctx = await superadmin()
  await importAndApply(ctx, 'ean', eanFile())
  assert.equal((await productCodeView()).items.find(item => item.name === 'Probiomax')?.code, null)
  await importAndApply(ctx, 'kode', kodeFile())
  assert.equal((await productCodeView()).items.find(item => item.name === 'Probiomax')?.code, 'PX')
})

test('cek nomor manufacturer produsen: belum diisi dan tidak ada di daftar ditulis berbeda', async () => {
  const ctx = await superadmin()
  await importAndApply(ctx, 'kode', kodeFile())
  await createProducer('KOSO', 'Produsen Tanpa Nomor')
  const unknown = await createProducer('LAIN', 'Produsen Nomor Lain')
  await db().update(producers).set({ manufacturerNo: 99 }).where(eq(producers.id, unknown))
  const { warnings } = await productCodeView()
  assert.ok(warnings.includes('Produsen Tanpa Nomor: nomor manufacturer belum diisi'))
  assert.ok(warnings.includes('Produsen Nomor Lain: nomor manufacturer 99 tidak ada di daftar Kode Manufacturer'))
})

test('Master PO tersimpan dan dicocokkan, impor identik ditahan, perubahan deadline terhitung', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()]] as const) await importAndApply(ctx, source, file)
  const summary = await importAndApply(ctx, 'po', masterPoFile())
  assert.deepEqual([summary.active?.n, summary.active?.origin], [1, 'impor'])
  const rows = await db().select().from(purchaseOrders)
  const probiomax = rows.find(row => row.product === 'Probiomax')
  assert.deepEqual([probiomax?.productCode, probiomax?.perBox, probiomax?.box, probiomax?.issues], ['PX', 15, 'Kardus L', []])
  assert.deepEqual(rows.find(row => row.product === 'Maxicure')?.issues, ['Produk belum cocok dengan master'])
  const identical = await startImport(ctx, 'po', masterPoFile())
  assert.deepEqual([identical.problems, identical.merge?.same, identical.merge?.conflicts], [[], 2, []])
  await assert.rejects(applyImport(ctx, 'po', identical.id, { note: null }, meta), { message: 'Tidak ada PO baru atau perubahan yang dipilih.' })
  const changed = CANTIGA_ORDERS.map((order, index) => (index === 0 ? { ...order, deadline: order.deadline + 1 } : order))
  const changedReview = await startImport(ctx, 'po', masterPoFile(changed))
  assert.deepEqual([changedReview.rowCount, changedReview.merge?.conflicts.map(conflict => conflict.changes.map(change => change.label))], [2, [['Deadline kirim']]])
  assert.equal(await auditCount('data_source.imported'), 4)
})

test('Master PO: file yang isinya sudah ada semua tidak bisa disimpan karena tidak ada PO baru atau perubahan yang dipilih, walau versi aktif menyimpan PO yang tidak ada di file', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  await importAndApply(ctx, 'po', masterPoFile())
  const again = await startImport(ctx, 'po', masterPoFile([CANTIGA_ORDERS[0]!]))
  assert.deepEqual([again.problems, again.merge?.same], [[], 1])
  await assert.rejects(applyImport(ctx, 'po', again.id, { note: null }, meta), { message: 'Tidak ada PO baru atau perubahan yang dipilih.' })
})

test('EAN-13 baru tanpa produk sebuah PO: peringatan menyebut nomor PO yang menjadi Perlu review', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(ctx, source, file)
  const withoutProbiomax = {
    name: 'Master EAN-13 v2.xlsx',
    bytes: buildXlsx({
      'ALL BARCODE': [
        [null, 'No', 'Brand', 'Manufacture', 'Category', 'Nama Product', 'Size', 'Kode (Negara)', 'KODE BARCODE'],
        [null, 1, 'Bluecore', 'Sri Jaya', 'Supplemen', 'Max Oil', '100 ml', 899, '899-1-001-0100-1'],
      ],
    }),
  }
  const review = await startImport(ctx, 'ean', withoutProbiomax)
  assert.ok(review.warnings.includes('1 PO menjadi Perlu review (Produk belum cocok dengan master): PO.001/CNTG/FLEXO/2026.'), review.warnings.join(' | '))
  assert.ok(!review.warnings.some(warning => warning.includes('PO.002/CNTG/FLEXO/2026')))
})

test('urutan PO di tabel kerja mengikuti urutan di versi Master PO', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  await importAndApply(ctx, 'po', masterPoFile([...CANTIGA_ORDERS].reverse()))
  const rows = await db().select({ number: purchaseOrders.number }).from(purchaseOrders).orderBy(asc(purchaseOrders.position))
  assert.deepEqual(rows.map(row => row.number), ['PO.002/CNTG/FLEXO/2026', 'PO.001/CNTG/FLEXO/2026'])
})

test('PO yang tidak ada di file baru tetap ada di tabel PO', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  await importAndApply(ctx, 'po', masterPoFile())
  const review = await startImport(ctx, 'po', masterPoFile([CANTIGA_ORDERS[1]!, { ...CANTIGA_ORDERS[0]!, no: 3, number: 'PO.003/CNTG/FLEXO/2026' }]))
  assert.ok(!review.warnings.some(warning => warning.includes('PO.001/CNTG/FLEXO/2026')), review.warnings.join(' | '))
  await applyImport(ctx, 'po', review.id, { note: null }, meta)
  assert.equal(await purchaseOrderCount(), 3)
})

test('angka harga tidak tersimpan di versi, hasil periksa, maupun tabel PO', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  await importAndApply(ctx, 'po', masterPoFile())
  await startImport(ctx, 'po', masterPoFile(CANTIGA_ORDERS.slice(0, 1)))
  const stored = JSON.stringify([await db().select().from(dataSourceVersions), await db().select().from(dataImports), await db().select().from(purchaseOrders)])
  assert.doesNotMatch(stored, new RegExp(String(PRICE)))
})

test('dua impor dari versi yang sama: simpan kedua ditolak', async () => {
  const ctx = await superadmin()
  const first = await startImport(ctx, 'kode', kodeFile())
  const second = await startImport(ctx, 'kode', kodeFile([['AG', 'AminoGrow']], 'Kode v2.xlsm'))
  await applyImport(ctx, 'kode', first.id, { note: null }, meta)
  await assert.rejects(applyImport(ctx, 'kode', second.id, { note: null }, meta), /Sumber ini baru diubah. Tutup, lalu periksa lagi./)
  assert.equal((await listSources()).find(item => item.source === 'kode')?.active?.label, 'Kode.xlsm')
})

test('dua sumber berbeda disimpan bersamaan: tabel PO mengikuti versi aktif keduanya', async () => {
  const ctx = await superadmin()
  const cantiga = await createProducer('CNTG', 'Cantiga')
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(ctx, source, file)
  const morePcs = CANTIGA_ORDERS.map((order, index) => (index === 0 ? { ...order, qty: 500 } : order))
  const poReview = await startImport(ctx, 'po', masterPoFile(morePcs))
  const kodeReview = await startImport(ctx, 'kode', kodeFile([['AG', 'AminoGrow']], 'Kode v2.xlsm'))
  await Promise.all([applyImport(ctx, 'po', poReview.id, { note: null, replace: [`${cantiga}:PO.001/CNTG/FLEXO/2026`] }, meta), applyImport(ctx, 'kode', kodeReview.id, { note: null }, meta)])
  const probiomax = (await db().select().from(purchaseOrders)).find(row => row.number === 'PO.001/CNTG/FLEXO/2026')
  assert.equal(probiomax?.qty, 500)
  assert.ok((await db().select().from(productCodes)).some(row => row.code === 'AG'))
})

test('hasil periksa kedaluwarsa setelah 30 menit', async () => {
  const ctx = await superadmin()
  const started = new Date()
  const review = await startImport(ctx, 'kode', kodeFile(), started)
  await assert.rejects(applyImport(ctx, 'kode', review.id, { note: null }, meta, new Date(started.getTime() + 31 * 60 * 1000)), /Hasil periksa sudah kedaluwarsa. Unggah file lagi./)
})

test('pulihkan versi membuat versi baru berasal pulihkan', async () => {
  const ctx = await superadmin()
  await importAndApply(ctx, 'kode', kodeFile())
  await importAndApply(ctx, 'kode', kodeFile([['AG', 'AminoGrow']], 'Kode v2.xlsm'))
  const restored = await restoreVersion(ctx, 'kode', 1, { note: 'Salah unggah', includeDeleted: false }, meta)
  assert.deepEqual([restored.active?.n, restored.active?.origin, restored.active?.label], [3, 'pulihkan', 'Pulihan versi 1: Kode.xlsm'])
  assert.equal(await auditCount('data_source.restored'), 1)
})

test('simpan tanpa konfirmasi password ditolak', async () => {
  const account = await signedIn('superadmin', 'Superadmin Tanpa Step Up')
  const ctx = await loadSession(account.cookie)
  assert.ok(ctx)
  const review = await startImport(ctx, 'kode', kodeFile())
  await assert.rejects(applyImport(ctx, 'kode', review.id, { note: null }, meta), (error: unknown) => error instanceof AppError && error.code === 'STEP_UP_REQUIRED')
})

test('file yang punya masalah tidak bisa disimpan', async () => {
  const ctx = await superadmin()
  const review = await startImport(ctx, 'po', masterPoFile())
  assert.ok(review.problems.length > 0)
  await assert.rejects(applyImport(ctx, 'po', review.id, { note: null }, meta), /Belum bisa disimpan./)
})

test('pratinjau pulihkan menampilkan perbedaan dan masalah sebelum password diminta', async () => {
  const ctx = await superadmin()
  await importAndApply(ctx, 'kode', kodeFile())
  await importAndApply(ctx, 'kode', kodeFile([['AG', 'AminoGrow']], 'Kode v2.xlsm'))
  const preview = await restorePreview('kode', 1, false)
  assert.notEqual(preview.summary, 'Tidak ada perbedaan')
  assert.ok(preview.totals.added + preview.totals.changed + preview.totals.removed > 0)
  assert.deepEqual(preview.problems, [])
  assert.deepEqual((await restorePreview('kode', 2, false)).problems, ['Isinya sama dengan versi yang sekarang dipakai.'])
})

const standardWeights = async (): Promise<Array<number | null>> => (await db().select({ weight: cartonStandards.weightGrams }).from(cartonStandards).orderBy(cartonStandards.position)).map(row => row.weight)

test('03B: Gross masuk ke standar kardus dan PO; berkas tanpa kolom memakai berat lama', async () => {
  const ctx = await superadmin()
  await createProducer('CNTG', 'Cantiga')
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(ctx, source, file)
  assert.deepEqual(await standardWeights(), [12550, 11200])
  const [po] = await db().select({ weight: purchaseOrders.cartonWeightGrams }).from(purchaseOrders).where(eq(purchaseOrders.number, 'PO.001/CNTG/FLEXO/2026'))
  assert.equal(po?.weight, 12550)
  const review = await startImport(ctx, 'karton', kartonFile({ gross: null, extraUser: 'AquaCure' }))
  assert.deepEqual(review.problems, [])
  assert.ok(review.warnings.includes('Kolom Gross (kg) tidak ditemukan di berkas; nilai lama dipakai.'))
  await applyImport(ctx, 'karton', review.id, { note: null }, meta)
  assert.deepEqual(await standardWeights(), [12550, 11200])
})

test('impor ulang berkas yang sha256-nya sama tetapi hasil uraiannya berbeda diterima', async () => {
  const ctx = await superadmin()
  await importAndApply(ctx, 'karton', kartonFile())
  const [active] = await db().select({ id: dataSourceActive.versionId }).from(dataSourceActive).where(eq(dataSourceActive.source, 'karton'))
  const [version] = await db().select({ content: dataSourceVersions.content }).from(dataSourceVersions).where(eq(dataSourceVersions.id, active?.id ?? ''))
  const rows = (version?.content as { rows: Array<Record<string, unknown>> }).rows.map(row => ({ ...row, weightGrams: undefined }))
  await db().update(dataSourceVersions).set({ content: { rows } }).where(eq(dataSourceVersions.id, active?.id ?? ''))
  const again = await startImport(ctx, 'karton', kartonFile())
  assert.deepEqual([again.problems, again.totals.changed], [[], 2])
  await importAndApply(ctx, 'karton', kartonFile({ extraUser: 'AquaCure' }))
  assert.deepEqual((await startImport(ctx, 'karton', kartonFile({ extraUser: 'AquaCure' }))).problems, ['Isinya sama dengan versi yang sekarang dipakai.'])
})

test('pulihkan versi 03B tanpa kolom berat membawa berat dari versi aktif', async () => {
  const ctx = await superadmin()
  await importAndApply(ctx, 'karton', kartonFile({ gross: null }))
  await importAndApply(ctx, 'karton', kartonFile({ extraUser: 'AquaCure' }))
  const preview = await restorePreview('karton', 1, false)
  assert.ok(preview.warnings.includes('Versi ini belum punya kolom Gross (kg); berat dari versi aktif dipakai.'))
  await restoreVersion(ctx, 'karton', 1, { note: null, includeDeleted: false }, meta)
  assert.deepEqual(await standardWeights(), [12550, 11200])
})
