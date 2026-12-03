import { test } from 'node:test'
import assert from 'node:assert/strict'
import { POST as decisionRoute } from '@/app/api/v1/reprint-requests/[id]/decision/route'
import { GET as pendingRoute } from '@/app/api/v1/reprint-requests/route'
import { AppError } from '@/domain/errors'
import type { LotInput } from '@/domain/po/lots'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { decideReprint, pendingReprints, requestReprint } from '@/server/services/reprint-service'
import { newId } from '@/server/security'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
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

const printedCarton = async () => {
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
  const { stickers: printed } = await printLabels(admin, po.id, { from: 1, to: 1 }, meta, NOW)
  return { admin, adminCookie: adminAccount.cookie, superadmin, superadminCookie: superadminAccount.cookie, po, cantigaId, printed }
}

test('cetak ulang label kardus: Admin mengajukan, Superadmin menyetujui, satu kali cetak', async () => {
  const { admin, superadmin, po } = await printedCarton()
  await assert.rejects(printLabels(admin, po.id, { index: 1, requestId: newId() }, meta, NOW), /Kardus 1 sudah pernah dicetak. Ajukan cetak ulang ke Superadmin./)
  const detail = await requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW)
  const request = detail.reprints[0]
  assert.ok(request)
  assert.deepEqual([request.status, request.label, request.by], ['menunggu', 'Label PO.001/CNTG/FLEXO/2026 · Kardus 1/25', 'Admin Cantiga'])
  await assert.rejects(requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW), /Permintaan cetak ulang ini sudah ada dan belum dipakai./)
  await assert.rejects(printLabels(admin, po.id, { index: 1, requestId: request.id }, meta, NOW), /Kardus 1 sudah pernah dicetak. Ajukan cetak ulang ke Superadmin./)
  const approved = await decideReprint(superadmin, request.id, { version: request.version, approve: true, note: '' }, meta, NOW)
  assert.equal(approved.status, 'disetujui')
  const run = await printLabels(admin, po.id, { index: 1, requestId: request.id }, meta, NOW)
  assert.equal(run.stickers.length, 1)
  assert.equal(run.detail.reprints[0]?.status, 'dipakai')
  assert.equal(run.detail.job?.cartons[0]?.print?.reason, 'stiker sobek')
  await assert.rejects(printLabels(admin, po.id, { index: 1, requestId: request.id }, meta, NOW), /Ajukan cetak ulang ke Superadmin/)
  assert.deepEqual([await auditCount('reprint.requested'), await auditCount('reprint.approved'), await auditCount('po.label_reprinted')], [1, 1, 1])
})

test('peran yang salah ditolak, penolakan wajib alasan dan boleh diajukan lagi', async () => {
  const { admin, superadmin, po } = await printedCarton()
  await assert.rejects(requestReprint(superadmin, po.id, { kind: 'label', index: 1, reason: 'uji coba' }, meta, NOW), /Cetak ulang diajukan Admin produsen./)
  await assert.rejects(requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'ab' }, meta, NOW), /Isi alasan cetak ulang./)
  const request = (await requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'uji coba' }, meta, NOW)).reprints[0]
  assert.ok(request)
  await assert.rejects(decideReprint(admin, request.id, { version: request.version, approve: true, note: '' }, meta, NOW), (error: unknown) => error instanceof AppError && error.code === 'FORBIDDEN')
  await assert.rejects(decideReprint(superadmin, request.id, { version: request.version, approve: false, note: 'x' }, meta, NOW), /Isi alasan penolakan./)
  const rejected = await decideReprint(superadmin, request.id, { version: request.version, approve: false, note: 'label masih bagus' }, meta, NOW)
  assert.deepEqual([rejected.status, rejected.note, rejected.decidedBy], ['ditolak', 'label masih bagus', 'Superadmin Cetak Ulang'])
  await assert.rejects(decideReprint(superadmin, request.id, { version: rejected.version, approve: true, note: '' }, meta, NOW), /Permintaan ini sudah diputuskan./)
  const again = await requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker basah' }, meta, NOW)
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
  const request = (await requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW)).reprints[0]
  assert.ok(request)
  assert.deepEqual((await pendingReprints(superadmin)).map(item => [item.producer, item.number, item.status]), [['Cantiga', 'PO.001/CNTG/FLEXO/2026', 'menunggu']])
  assert.equal(await errorCode(await call(pendingRoute, { cookie: adminCookie })), 'FORBIDDEN')
  assert.equal((await call(pendingRoute, { cookie: superadminCookie })).status, 200)
  assert.equal(await errorCode(await call(decisionRoute, { method: 'POST', cookie: adminCookie, params: { id: request.id }, body: { version: request.version, approve: true, note: '' } })), 'FORBIDDEN')
  const other = await contextOf((await signedIn('admin', 'Admin Lain', await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 }))).cookie)
  await assert.rejects(requestReprint(other, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW), { code: 'NOT_FOUND' })
})

test('Pengajuan diterima hanya untuk Admin, tetap ada setelah kardusnya dipacking, dan hilang setelah dicetak ulang', async () => {
  const { admin, superadmin, po, cantigaId, printed } = await printedCarton()
  const asked = (await requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW)).reprints[0]
  assert.ok(asked)
  await decideReprint(superadmin, asked.id, { version: asked.version, approve: true, note: '' }, meta, NOW)
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)?.reprintOk, true)
  assert.equal((await listPurchaseOrders(superadmin, NOW)).find(row => row.id === po.id)?.reprintOk, false)
  await packOne(await secondStaff(cantigaId, 'Staf Satu', 'ST-01'), printed[0]!, NOW)
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)?.reprintOk, true)
  const run = await printLabels(admin, po.id, { index: 1, requestId: asked.id }, meta, NOW)
  assert.deepEqual(run.stickers.map(sticker => sticker.barcode), [printed[0]!.barcode])
  assert.equal(run.detail.job?.cartons.find(carton => carton.index === 1)?.status, 'Selesai packing')
  assert.equal((await listPurchaseOrders(admin, NOW)).find(row => row.id === po.id)?.reprintOk, false)
  assert.equal((await pendingReprints(superadmin)).find(row => row.id === asked.id)?.status, 'dipakai')
})

test('kardus yang sudah dipacking tidak bisa diajukan cetak ulang', async () => {
  const { admin, po, cantigaId, printed } = await printedCarton()
  await packOne(await secondStaff(cantigaId, 'Staf Satu', 'ST-01'), printed[0]!, NOW)
  await assert.rejects(requestReprint(admin, po.id, { kind: 'label', index: 1, reason: 'stiker sobek' }, meta, NOW), { message: 'Kardus 1 sudah dipacking. Cetak ulang tidak bisa diajukan.' })
})
