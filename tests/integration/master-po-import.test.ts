import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { asc, desc, eq, sql } from 'drizzle-orm'
import type { SourceKind } from '@/domain/sources/versions'
import { formatDay } from '@/lib/format'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents, dataImports, purchaseOrders } from '@/server/db/schema'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { createPurchaseOrder, listPurchaseOrders, updatePurchaseOrder } from '@/server/services/po-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { CANTIGA_ORDERS, eanFile, kartonFile, kodeFile, masterPoFile, type FixtureOrder, type SourceFile } from '../support/source-files'
import { superadminWithStepUp } from './flows'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000012', ip: '10.0.0.12', userAgent: 'integration-test' }
const NOW = new Date('2026-11-18T03:00:00.000Z')

const key = (cantiga: string, number: string): string => `${cantiga}:${number}`

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

const seeded = async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const superadmin = await superadminWithStepUp('Superadmin Gabung')
  const ctx = await loadSession(superadmin.cookie)
  assert.ok(ctx)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(ctx, source, file)
  return { cantiga, ctx }
}

test('Periksa: PO baru, sama persis, dan berbeda dengan label kolom Indonesia dan laporan tab', async () => {
  const { ctx } = await seeded()
  const review = await startImport(ctx, 'po', masterPoFile([{ ...CANTIGA_ORDERS[0]!, deadline: 46350 }, CANTIGA_ORDERS[1]!, { ...CANTIGA_ORDERS[0]!, no: 3, number: 'PO.003/CNTG/FLEXO/2026' }]))
  assert.deepEqual([review.problems, review.totals.added, review.merge?.same], [[], 1, 1])
  assert.match(review.added[0]?.label ?? '', /^PO\.003\/CNTG\/FLEXO\/2026/)
  assert.deepEqual(
    review.merge?.conflicts.map(item => [item.number, item.changes, item.locked]),
    [['PO.001/CNTG/FLEXO/2026', [{ label: 'Deadline kirim', before: formatDay('2026-11-20'), after: formatDay('2026-11-24') }], null]],
  )
  assert.deepEqual(review.tabs, { read: [{ name: 'PO Cantiga', orders: 3 }], skipped: ['Ringkasan'] })
})

test('Periksa file bermasalah: tanpa rencana dan tanpa daftar perbedaan', async () => {
  const { ctx } = await seeded()
  const review = await startImport(ctx, 'po', masterPoFile([{ ...CANTIGA_ORDERS[0]!, qty: 0 }]))
  assert.ok(review.problems.length > 0)
  assert.deepEqual([review.merge, review.totals, review.tabs?.read], [null, { added: 0, changed: 0, removed: 0 }, [{ name: 'PO Cantiga', orders: 0 }]])
})

test('Simpan sebagian Ganti: yang dipilih berubah, yang diabaikan mempertahankan hasil Ubah PO', async () => {
  const { cantiga, ctx } = await seeded()
  const [po001] = (await listPurchaseOrders(ctx, NOW)).filter(item => item.number === 'PO.001/CNTG/FLEXO/2026')
  await updatePurchaseOrder(
    ctx,
    po001!.id,
    { producerId: cantiga, number: 'PO.001/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-12-05', ean13: PROBIOMAX_SNAPSHOT.ean13 ?? '', qty: 375 },
    'uji ubah',
    meta,
    NOW,
  )
  const review = await startImport(ctx, 'po', masterPoFile([CANTIGA_ORDERS[0]!, { ...CANTIGA_ORDERS[1]!, qty: 80 }]))
  assert.equal(review.merge?.conflicts.length, 2)
  await applyImport(ctx, 'po', review.id, { note: null, replace: [key(cantiga, 'PO.002/CNTG/FLEXO/2026')] }, meta)
  const rows = await db().select().from(purchaseOrders)
  assert.deepEqual([rows.find(row => row.number === 'PO.001/CNTG/FLEXO/2026')?.deadline, rows.find(row => row.number === 'PO.002/CNTG/FLEXO/2026')?.qty], ['2026-12-05', 80])
})

test('label tercetak dengan Kode SKU file yang menunjuk produk lain: terkunci walau EAN-13 dipilih di aplikasi', async () => {
  const { cantiga, ctx } = await seeded()
  const [po001] = (await listPurchaseOrders(ctx, NOW)).filter(item => item.number === 'PO.001/CNTG/FLEXO/2026')
  await updatePurchaseOrder(
    ctx,
    po001!.id,
    { producerId: cantiga, number: 'PO.001/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-11-21', ean13: PROBIOMAX_SNAPSHOT.ean13 ?? '', qty: 375 },
    'uji ubah',
    meta,
    NOW,
  )
  await markPrinted(await markPrepared(cantiga, 'PO.001/CNTG/FLEXO/2026', PROBIOMAX_SNAPSHOT, ctx.userId), 1, 'CNTG-26-0001-001', null, ctx.userId)
  const review = await startImport(ctx, 'po', masterPoFile([{ ...CANTIGA_ORDERS[0]!, sku: '899-1-001-0100-1' }, CANTIGA_ORDERS[1]!]))
  assert.match(review.merge?.conflicts[0]?.locked ?? '', /^Label kardus sudah dicetak: produk/)
})

test('Buat PO di antara Periksa dan Simpan: simpan ditolak', async () => {
  const { cantiga, ctx } = await seeded()
  const review = await startImport(ctx, 'po', masterPoFile([...CANTIGA_ORDERS, { ...CANTIGA_ORDERS[0]!, no: 3, number: 'PO.003/CNTG/FLEXO/2026' }]))
  await createPurchaseOrder(ctx, { producerId: cantiga, number: 'PO.004/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-11-30', ean13: PROBIOMAX_SNAPSHOT.ean13 ?? '', qty: 30 }, null, meta, NOW)
  await assert.rejects(applyImport(ctx, 'po', review.id, { note: null }, meta), { code: 'VERSION_CONFLICT', message: 'Sumber ini baru diubah. Tutup, lalu periksa lagi.' })
})

test('pilihan Ganti yang bukan PO berbeda, tanpa perubahan, dan Ganti untuk sumber lain ditolak', async () => {
  const { cantiga, ctx } = await seeded()
  const same = await startImport(ctx, 'po', masterPoFile())
  await assert.rejects(applyImport(ctx, 'po', same.id, { note: null, replace: [key(cantiga, 'PO.001/CNTG/FLEXO/2026')] }, meta), {
    message: 'Pilihan Ganti tidak cocok dengan hasil periksa. Tutup, lalu periksa lagi.',
  })
  await assert.rejects(applyImport(ctx, 'po', same.id, { note: null }, meta), { message: 'Tidak ada PO baru atau perubahan yang dipilih.' })
  const kode = await startImport(ctx, 'kode', kodeFile([['AG', 'AminoGrow']], 'Kode v2.xlsm'))
  await assert.rejects(applyImport(ctx, 'kode', kode.id, { note: null, replace: ['x'] }, meta), { message: 'Pilihan Ganti hanya untuk Master PO.' })
})

test('PO baru di akhir dengan no terbesar + 1, ringkasan versi, dan audit jumlah serta nomor yang diganti', async () => {
  const { cantiga, ctx } = await seeded()
  const file = masterPoFile([{ ...CANTIGA_ORDERS[0]!, no: 1, number: 'PO.003/CNTG/FLEXO/2026' }, { ...CANTIGA_ORDERS[0]!, qty: 400 }])
  const review = await startImport(ctx, 'po', file)
  await applyImport(ctx, 'po', review.id, { note: 'uji gabung', replace: [key(cantiga, 'PO.001/CNTG/FLEXO/2026')] }, meta)
  const rows = await db().select().from(purchaseOrders).orderBy(asc(purchaseOrders.position))
  assert.deepEqual(
    rows.map(row => [row.number, row.no]),
    [
      ['PO.001/CNTG/FLEXO/2026', 1],
      ['PO.002/CNTG/FLEXO/2026', 2],
      ['PO.003/CNTG/FLEXO/2026', 3],
    ],
  )
  const [event] = await db().select().from(auditEvents).where(eq(auditEvents.action, 'data_source.imported')).orderBy(desc(auditEvents.id)).limit(1)
  assert.deepEqual(event?.after, {
    n: 2,
    label: 'MASTER PO.xlsm',
    summary: '1 baru, 1 berubah, 0 hilang',
    added: 1,
    same: 0,
    replaced: 1,
    ignored: 0,
    replacedNumbers: ['PO.001/CNTG/FLEXO/2026'],
    fileSha256: createHash('sha256').update(file.bytes).digest('hex'),
  })
})

test('hasil periksa Master PO dari sebelum aturan gabung (tanpa layar gabung) dianggap kedaluwarsa', async () => {
  const { ctx } = await seeded()
  const review = await startImport(ctx, 'po', masterPoFile([...CANTIGA_ORDERS, { ...CANTIGA_ORDERS[0]!, no: 3, number: 'PO.003/CNTG/FLEXO/2026' }]))
  await db()
    .update(dataImports)
    .set({ review: sql`json_remove(${dataImports.review}, '$.tabs', '$.merge')` })
    .where(eq(dataImports.id, review.id))
  await assert.rejects(applyImport(ctx, 'po', review.id, { note: null }, meta), { message: 'Hasil periksa sudah kedaluwarsa. Unggah file lagi.' })
})

test('Ganti yang membuat kode kardus bentrok tidak terlihat di Periksa dan ditolak saat Simpan', async () => {
  const { cantiga, ctx } = await seeded()
  const older: FixtureOrder = { no: 3, number: 'PO.1/CNTG/FLEXO/2026', deadline: 46346, product: 'Probiomax', variant: '500 ml', qty: 30, issued: 45978 }
  await importAndApply(ctx, 'po', masterPoFile([...CANTIGA_ORDERS, older]))
  const review = await startImport(ctx, 'po', masterPoFile([{ ...older, issued: 46343 }]))
  assert.deepEqual(review.problems, [])
  assert.deepEqual(
    review.merge?.conflicts.map(conflict => conflict.number),
    ['PO.1/CNTG/FLEXO/2026'],
  )
  await assert.rejects(applyImport(ctx, 'po', review.id, { note: null, replace: [key(cantiga, 'PO.1/CNTG/FLEXO/2026')] }, meta), {
    message: 'Nomor PO.001/CNTG/FLEXO/2026 dan PO.1/CNTG/FLEXO/2026 menghasilkan kode kardus yang sama',
  })
})

test('Periksa memberi masalah huruf besar-kecil bersama daftar PO berbeda di layar gabung', async () => {
  const { ctx } = await seeded()
  const review = await startImport(ctx, 'po', masterPoFile([{ ...CANTIGA_ORDERS[0]!, qty: 400 }, { ...CANTIGA_ORDERS[1]!, number: 'po.002/cntg/flexo/2026' }]))
  assert.deepEqual(review.problems, ['Nomor po.002/cntg/flexo/2026 sudah ada sebagai PO.002/CNTG/FLEXO/2026. Samakan huruf besar-kecilnya di file.'])
  assert.deepEqual(
    review.merge?.conflicts.map(conflict => conflict.number),
    ['PO.001/CNTG/FLEXO/2026'],
  )
})

