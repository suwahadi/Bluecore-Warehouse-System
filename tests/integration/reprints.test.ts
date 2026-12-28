import { test } from 'node:test'
import assert from 'node:assert/strict'
import { and, eq, inArray } from 'drizzle-orm'
import { POST as decisionRoute } from '@/app/api/v1/reprint-requests/[id]/decision/route'
import { GET as pendingRoute } from '@/app/api/v1/reprint-requests/route'
import { AppError } from '@/domain/errors'
import type { LotInput } from '@/domain/po/lots'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { cartons, reprintRequests } from '@/server/db/schema'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { createPurchaseOrder, listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { confirmReprint, decideReprint, ownReprints, pendingReprints, requestReprint } from '@/server/services/reprint-service'
import { newId } from '@/server/security'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { jobIdOf } from '../support/issues'
import { packOne, secondStaff } from '../support/packing'
import { eanFile, kartonFile, kodeFile, masterPoFile, type SourceFile } from '../support/source-files'
import { signedIn, superadminWithStepUp } from './flows'
import { auditCount, call, createProducer, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000011', ip: '10.0.0.11', userAgent: 'integration-test' }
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

const printedCarton = async (printTo = 1) => {
  const cantigaId = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const superadminAccount = await superadminWithStepUp('Superadmin Cetak Ulang')
  const superadmin = await contextOf(superadminAccount.cookie)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(superadmin, source, file)
  const adminAccount = await signedIn('admin', 'Admin Cantiga', cantigaId)
  const admin = await contextOf(adminAccount.cookie)
  const po = (await listPurchaseOrders(admin, NOW)).find(item => item.number === 'PO.001/CNTG/FLEXO/2026')
  assert.ok(po)
  await saveLots(admin, po.id, ONE_BATCH, meta, NOW)
  await printBatchLabels(admin, po.id, { size: 'besar' }, meta, NOW)
  const { stickers: printed } = await printLabels(admin, po.id, { from: 1, to: printTo }, meta, NOW)
  return { admin, adminCookie: adminAccount.cookie, superadmin, superadminCookie: superadminAccount.cookie, po, cantigaId, printed }
}

const NOT_APPROVED = 'Cetak ulang belum disetujui Superadmin.'
const ASK_FIRST = 'Isi dulu: tercetak sampai kardus berapa?'

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, offset) => from + offset)

const ask = (admin: AuthContext, poId: string, from: number, to: number, reason = 'stiker sobek') => requestReprint(admin, poId, { kind: 'label', from, to, reason }, meta, NOW)

const requestRow = async (id: string) => {
  const [row] = await db().select().from(reprintRequests).where(eq(reprintRequests.id, id))
  assert.ok(row)
  return row
}

const permitOf = async (id: string) => {
  const { status, usedIndexes, pendingIndexes } = await requestRow(id)
  return { status, used: usedIndexes ?? [], pending: pendingIndexes ?? [] }
}

const approve = async (superadmin: AuthContext, id: string) => {
  await decideReprint(superadmin, id, { version: (await requestRow(id)).version, approve: true, note: '' }, meta, NOW)
}

const confirm = async (admin: AuthContext, id: string, lastPrinted: number | null) => confirmReprint(admin, id, { version: (await requestRow(id)).version, lastPrinted }, meta, NOW)

const bigPo = async (from: number, to: number) => {
  const setup = await printedCarton()
  const big = await createPurchaseOrder(setup.superadmin, { producerId: setup.cantigaId, number: 'PO.009/CNTG/FLEXO/2026', issued: '2026-11-17', planned: '', deadline: '2026-12-30', ean13: setup.po.ean13!, qty: 900 }, null, meta, NOW)
  await saveLots(setup.admin, big.id, ONE_BATCH, meta, NOW)
  await printBatchLabels(setup.admin, big.id, { size: 'besar' }, meta, NOW)
  const { stickers: first } = await printLabels(setup.admin, big.id, { from: 1, to: 60 }, meta, NOW)
  const request = (await ask(setup.admin, big.id, from, to)).reprints[0]
  assert.ok(request)
  await approve(setup.superadmin, request.id)
  return { ...setup, big, first, requestId: request.id }
}

const ship = async (number: string, indexes: number[]) => {
  await db()
    .update(cartons)
    .set({ status: 'terkirim' })
    .where(and(eq(cartons.jobId, await jobIdOf(number)), inArray(cartons.index, indexes)))
}

test('satu kardus: Admin mengajukan, Superadmin menyetujui, dicetak, lalu dijawab', async () => {
  const { admin, superadmin, po } = await printedCarton()
  await assert.rejects(printLabels(admin, po.id, { requestId: newId() }, meta, NOW), { message: NOT_APPROVED })
  const request = (await ask(admin, po.id, 1, 1)).reprints[0]
  assert.ok(request)
  assert.deepEqual([request.status, request.label, request.by, request.cartons, request.left], ['menunggu', 'Label PO.001/CNTG/FLEXO/2026 · Kardus 1', 'Admin Cantiga', [1], [1]])
  await assert.rejects(ask(admin, po.id, 1, 1), { message: 'Kardus 1 masih ada di pengajuan cetak ulang lain.' })
  await assert.rejects(printLabels(admin, po.id, { requestId: request.id }, meta, NOW), { message: NOT_APPROVED })
  await approve(superadmin, request.id)
  const run = await printLabels(admin, po.id, { requestId: request.id }, meta, NOW)
  assert.deepEqual([run.stickers.length, run.detail.reprints[0]?.status, run.detail.reprints[0]?.pending], [1, 'disetujui', [1]])
  assert.equal(await auditCount('po.label_reprinted'), 0)
  const done = await confirm(admin, request.id, 1)
  assert.deepEqual([done.reprints[0]?.status, done.job?.cartons[0]?.print?.reason, done.job?.cartons[0]?.print?.count], ['dipakai', 'stiker sobek', 2])
  await assert.rejects(printLabels(admin, po.id, { requestId: request.id }, meta, NOW), { message: 'Semua label di pengajuan ini sudah dicetak.' })
  assert.deepEqual([await auditCount('reprint.requested'), await auditCount('reprint.approved'), await auditCount('po.label_reprinted')], [1, 1, 1])
})

test('satu pengajuan 20–50, berhenti di 35, dilanjutkan tanpa pengajuan baru', async () => {
  const { admin, big, first, requestId } = await bigPo(20, 50)
  assert.equal((await requestRow(requestId)).label, 'Label PO.009/CNTG/FLEXO/2026 · Kardus 20–50')
  const run = await printLabels(admin, big.id, { requestId }, meta, NOW)
  assert.deepEqual(run.stickers.map(sticker => sticker.index), range(20, 50))
  assert.deepEqual(run.stickers.map(sticker => sticker.barcode), first.slice(19, 50).map(sticker => sticker.barcode))
  await confirm(admin, requestId, 35)
  assert.deepEqual(await permitOf(requestId), { status: 'sebagian', used: range(20, 35), pending: [] })
  const next = await printLabels(admin, big.id, { requestId }, meta, NOW)
  assert.deepEqual(next.stickers.map(sticker => sticker.index), range(36, 50))
  const done = await confirm(admin, requestId, 50)
  assert.deepEqual(await permitOf(requestId), { status: 'dipakai', used: range(20, 50), pending: [] })
  assert.deepEqual(done.job?.cartons.filter(carton => carton.print?.count === 2).map(carton => carton.index), range(20, 50))
})

test('mencetak lagi sebelum pertanyaan dijawab ditolak, dan pertanyaannya tersimpan', async () => {
  const { admin, big, requestId } = await bigPo(20, 50)
  await printLabels(admin, big.id, { requestId }, meta, NOW)
  await assert.rejects(printLabels(admin, big.id, { requestId }, meta, NOW), { message: ASK_FIRST })
  const [request] = (await purchaseOrderDetail(admin, big.id, NOW)).reprints
  assert.deepEqual([request?.pending, request?.left], [range(20, 50), []])
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === big.id)?.reprintOk, true)
})

test('Belum ada yang tercetak mengembalikan izin utuh, tanpa riwayat cetak, dan tercatat di audit', async () => {
  const { admin, big, requestId } = await bigPo(20, 50)
  await printLabels(admin, big.id, { requestId }, meta, NOW)
  const detail = await confirm(admin, requestId, null)
  assert.deepEqual(await permitOf(requestId), { status: 'disetujui', used: [], pending: [] })
  assert.deepEqual([detail.reprints[0]?.left, detail.job?.cartons[19]?.print?.count], [range(20, 50), 1])
  assert.equal(await auditCount('po.label_reprinted'), 1)
})

test('jawaban di luar kardus yang dikirim, versi lama, dan jawaban tanpa pertanyaan ditolak', async () => {
  const { admin, superadmin, big, requestId } = await bigPo(20, 50)
  await assert.rejects(confirm(admin, requestId, 20), { message: 'Tidak ada label yang menunggu jawaban.' })
  await printLabels(admin, big.id, { requestId }, meta, NOW)
  for (const wrong of [19, 51]) await assert.rejects(confirm(admin, requestId, wrong), { message: 'Pilih salah satu dari kardus 20–50.' })
  await assert.rejects(confirmReprint(admin, requestId, { version: 1, lastPrinted: 20 }, meta, NOW), { code: 'VERSION_CONFLICT' })
  await assert.rejects(confirm(superadmin, requestId, 20), { code: 'FORBIDDEN' })
  const other = await contextOf((await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 }))).cookie)
  await assert.rejects(confirm(other, requestId, 20), { code: 'NOT_FOUND' })
})

test('dua permintaan cetak bersamaan: satu berhasil, satu ditolak', async () => {
  const { admin, big, requestId } = await bigPo(20, 50)
  const results = await Promise.allSettled([printLabels(admin, big.id, { requestId }, meta, NOW), printLabels(admin, big.id, { requestId }, meta, NOW)])
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected'])
  const refused = results.find(result => result.status === 'rejected')
  assert.equal(refused?.reason.message, ASK_FIRST)
})

test('pengajuan yang beririsan ditolak seluruhnya dan menyebut kardusnya; yang sudah dipakai boleh lagi', async () => {
  const { admin, big, requestId } = await bigPo(20, 50)
  await assert.rejects(ask(admin, big.id, 30, 60), { message: 'Kardus 30–50 masih ada di pengajuan cetak ulang lain.' })
  await printLabels(admin, big.id, { requestId }, meta, NOW)
  await assert.rejects(ask(admin, big.id, 50, 60), { message: 'Kardus 50 masih ada di pengajuan cetak ulang lain.' })
  await confirm(admin, requestId, 35)
  assert.deepEqual((await ask(admin, big.id, 20, 35)).reprints.find(item => item.status === 'menunggu')?.cartons, range(20, 35))
})

test('lebih dari 50 kardus dicetak per potongan 50', async () => {
  const { admin, big, requestId } = await bigPo(1, 60)
  const run = await printLabels(admin, big.id, { requestId }, meta, NOW)
  assert.deepEqual([run.stickers.length, run.detail.reprints[0]?.left], [50, range(51, 60)])
  await confirm(admin, requestId, 50)
  assert.deepEqual((await printLabels(admin, big.id, { requestId }, meta, NOW)).stickers.map(sticker => sticker.index), range(51, 60))
})

test('kardus yang belum dicetak dilewati, rentang tanpa kardus yang memenuhi syarat ditolak', async () => {
  const { admin, po } = await printedCarton(3)
  await assert.rejects(ask(admin, po.id, 4, 25), { message: 'Tidak ada label yang bisa diajukan di rentang ini.' })
  assert.deepEqual((await ask(admin, po.id, 2, 25)).reprints[0]?.cartons, [2, 3])
})

test('kardus Selesai boleh diajukan, kardus Terkirim tidak', async () => {
  const { admin, po, cantigaId, printed } = await printedCarton(2)
  await packOne(await secondStaff(cantigaId, 'Staf Satu', 'ST-01'), printed[0]!, NOW)
  await ship(po.number, [2])
  assert.deepEqual((await ask(admin, po.id, 1, 2)).reprints[0]?.cartons, [1])
})

test('kardus yang menjadi Terkirim setelah disetujui dikeluarkan dari sisa izin', async () => {
  const { admin, big, requestId } = await bigPo(20, 50)
  await ship(big.number, range(41, 50))
  assert.deepEqual((await purchaseOrderDetail(admin, big.id, NOW)).reprints[0]?.left, range(20, 40))
  assert.equal((await printLabels(admin, big.id, { requestId }, meta, NOW)).stickers.length, 21)
  await confirm(admin, requestId, 40)
  assert.equal((await permitOf(requestId)).status, 'dipakai')
})

test('semua kardusnya sudah Terkirim: tidak ada yang dicetak dan tanda Pengajuan diterima hilang', async () => {
  const { admin, big, requestId } = await bigPo(20, 50)
  await ship(big.number, range(20, 50))
  await assert.rejects(printLabels(admin, big.id, { requestId }, meta, NOW), { message: 'Kardus di pengajuan ini sudah Terkirim.' })
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === big.id)?.reprintOk, false)
})

test('pengajuan lama satu kardus dicetak dengan cara baru sampai dipakai, juga sebelum diisi ulang', async () => {
  const { admin, superadmin, po } = await printedCarton()
  for (const filled of [true, false]) {
    const legacyId = newId()
    await db()
      .insert(reprintRequests)
      .values({ id: legacyId, producerId: admin.producer!.id, jobId: await jobIdOf(po.number), kind: 'label', cartonIndex: 1, cartonIndexes: filled ? [1] : null, usedIndexes: filled ? [] : null, label: 'Label lama · Kardus 1/25', reason: 'stiker sobek', requestedBy: admin.userId, requestedAt: NOW, status: 'disetujui', decidedBy: superadmin.userId, decidedAt: NOW })
    await assert.rejects(ask(admin, po.id, 1, 1), { message: 'Kardus 1 masih ada di pengajuan cetak ulang lain.' })
    assert.equal((await printLabels(admin, po.id, { requestId: legacyId }, meta, NOW)).stickers.length, 1)
    await confirm(admin, legacyId, 1)
    assert.deepEqual(await permitOf(legacyId), { status: 'dipakai', used: [1], pending: [] })
  }
})

test('peran yang salah ditolak, penolakan wajib alasan dan boleh diajukan lagi', async () => {
  const { admin, superadmin, po } = await printedCarton()
  await assert.rejects(ask(superadmin, po.id, 1, 1, 'uji coba'), /Cetak ulang diajukan Admin produsen./)
  await assert.rejects(ask(admin, po.id, 1, 1, 'ab'), /Isi alasan cetak ulang./)
  const request = (await ask(admin, po.id, 1, 1, 'uji coba')).reprints[0]
  assert.ok(request)
  await assert.rejects(decideReprint(admin, request.id, { version: request.version, approve: true, note: '' }, meta, NOW), (error: unknown) => error instanceof AppError && error.code === 'FORBIDDEN')
  await assert.rejects(decideReprint(superadmin, request.id, { version: request.version, approve: false, note: 'x' }, meta, NOW), /Isi alasan penolakan./)
  const rejected = await decideReprint(superadmin, request.id, { version: request.version, approve: false, note: 'label masih bagus' }, meta, NOW)
  assert.deepEqual([rejected.status, rejected.note, rejected.decidedBy], ['ditolak', 'label masih bagus', 'Superadmin Cetak Ulang'])
  await assert.rejects(decideReprint(superadmin, request.id, { version: rejected.version, approve: true, note: '' }, meta, NOW), /Permintaan ini sudah diputuskan./)
  const again = await ask(admin, po.id, 1, 1, 'stiker basah')
  assert.equal(again.reprints.filter(item => item.status === 'menunggu').length, 1)
})

test('cetak ulang label batch lewat pengajuan yang disetujui', async () => {
  const { admin, superadmin, po } = await printedCarton()
  await assert.rejects(printBatchLabels(admin, po.id, { size: 'besar' }, meta, NOW), /Label batch PO ini sudah dicetak. Ajukan cetak ulang ke Superadmin./)
  const request = (await requestReprint(admin, po.id, { kind: 'batch', reason: 'stiker rusak' }, meta, NOW)).reprints[0]
  assert.ok(request)
  assert.equal(request.label, 'Label batch PO.001/CNTG/FLEXO/2026')
  await decideReprint(superadmin, request.id, { version: request.version, approve: true, note: '' }, meta, NOW)
  const printed = await printBatchLabels(admin, po.id, { size: 'kecil', requestId: request.id }, meta, NOW)
  assert.deepEqual([printed.detail.batchLabels.length, printed.detail.reprints[0]?.status], [2, 'dipakai'])
  await assert.rejects(printBatchLabels(admin, po.id, { size: 'kecil', requestId: request.id }, meta, NOW), /Label batch PO ini sudah dicetak. Ajukan cetak ulang ke Superadmin./)
})

test('daftar pengajuan hanya untuk Superadmin dan mencakup semua produsen', async () => {
  const { admin, adminCookie, superadmin, superadminCookie, po } = await printedCarton()
  const request = (await requestReprint(admin, po.id, { kind: 'label', from: 1, to: 1, reason: 'stiker sobek' }, meta, NOW)).reprints[0]
  assert.ok(request)
  assert.deepEqual((await pendingReprints(superadmin)).map(item => [item.producer, item.number, item.status]), [['Cantiga', 'PO.001/CNTG/FLEXO/2026', 'menunggu']])
  assert.equal(await errorCode(await call(pendingRoute, { cookie: adminCookie })), 'FORBIDDEN')
  assert.equal((await call(pendingRoute, { cookie: superadminCookie })).status, 200)
  assert.equal(await errorCode(await call(decisionRoute, { method: 'POST', cookie: adminCookie, params: { id: request.id }, body: { version: request.version, approve: true, note: '' } })), 'FORBIDDEN')
  const other = await contextOf((await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 }))).cookie)
  await assert.rejects(requestReprint(other, po.id, { kind: 'label', from: 1, to: 1, reason: 'stiker sobek' }, meta, NOW), { code: 'NOT_FOUND' })
})

test('Pengajuan diterima hanya untuk Admin, tetap ada setelah kardusnya dipacking, dan hilang setelah dicetak ulang', async () => {
  const { admin, superadmin, po, cantigaId, printed } = await printedCarton()
  const asked = (await requestReprint(admin, po.id, { kind: 'label', from: 1, to: 1, reason: 'stiker sobek' }, meta, NOW)).reprints[0]
  assert.ok(asked)
  await decideReprint(superadmin, asked.id, { version: asked.version, approve: true, note: '' }, meta, NOW)
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)?.reprintOk, true)
  assert.equal((await listPurchaseOrders(superadmin, NOW)).find(row => row.id === po.id)?.reprintOk, false)
  await packOne(await secondStaff(cantigaId, 'Staf Satu', 'ST-01'), printed[0]!, NOW)
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)?.reprintOk, true)
  const run = await printLabels(admin, po.id, { requestId: asked.id }, meta, NOW)
  assert.deepEqual(run.stickers.map(sticker => sticker.barcode), [printed[0]!.barcode])
  assert.equal(run.detail.job?.cartons.find(carton => carton.index === 1)?.status, 'Selesai packing')
  await confirm(admin, asked.id, 1)
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)?.reprintOk, false)
  assert.equal((await pendingReprints(superadmin)).find(row => row.id === asked.id)?.status, 'dipakai')
})

test('Admin melihat pengajuannya sendiri yang terbuka dan yang ditolak dalam 7 hari terakhir', async () => {
  const { admin, superadmin, po, printed } = await printedCarton(3)
  const day = 24 * 60 * 60_000
  const first = (await ask(admin, po.id, 1, 1, 'stiker sobek')).reprints[0]
  assert.ok(first)
  assert.deepEqual((await ownReprints(admin, NOW)).map(item => [item.id, item.status]), [[first.id, 'menunggu']])
  await decideReprint(superadmin, first.id, { version: first.version, approve: false, note: 'label masih bagus' }, meta, NOW)
  assert.deepEqual((await ownReprints(admin, new Date(NOW.getTime() + 7 * day - 1000))).map(item => [item.status, item.note]), [['ditolak', 'label masih bagus']])
  assert.deepEqual(await ownReprints(admin, new Date(NOW.getTime() + 7 * day + 1000)), [])
  const second = (await ask(admin, po.id, 2, 2, 'printer macet')).reprints.find(item => item.status === 'menunggu')
  assert.ok(second)
  await decideReprint(superadmin, second.id, { version: second.version, approve: true, note: '' }, meta, NOW)
  assert.deepEqual((await ownReprints(admin, NOW)).map(item => item.status), ['disetujui', 'ditolak'])
  await db().update(cartons).set({ status: 'terkirim' }).where(eq(cartons.code, printed[1]!.code))
  assert.deepEqual((await ownReprints(admin, NOW)).map(item => item.status), ['ditolak'])
  const other = await contextOf((await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 }))).cookie)
  assert.deepEqual(await ownReprints(other, NOW), [])
  await assert.rejects(ownReprints(superadmin, NOW), { code: 'FORBIDDEN' })
})
