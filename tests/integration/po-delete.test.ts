import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DELETE as deleteRoute } from '@/app/api/v1/purchase-orders/[id]/route'
import type { RequestMeta } from '@/server/audit'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { openCarton } from '@/server/services/packing-service'
import { deletePurchaseOrder, listPurchaseOrders } from '@/server/services/po-service'
import { printLabels } from '@/server/services/production-service'
import { requestReprint } from '@/server/services/reprint-service'
import { printShipment } from '@/server/services/shipment-service'
import { cartonStatuses, closuresOf, jobActivity, jobIdOf, recordReject, requestStatuses } from '../support/issues'
import { PACKING_NOW as NOW, packingSetup } from '../support/packing'
import { shippingSetup } from '../support/shipping'
import { eanFile, MAXICURE_EAN_ROW } from '../support/source-files'
import { confirmStepUp, signedIn } from './flows'
import { auditCount, call, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000043', ip: '10.0.0.43', userAgent: 'integration-test' }

const UNPROCESSED = 'PO.002/CNTG/FLEXO/2026'

const removerFor = async (poId: string) => {
  const { cookie } = await signedIn('superadmin', 'Superadmin Hapus')
  return { cookie, remove: (body: { reason?: string }) => call(deleteRoute, { method: 'DELETE', cookie, params: { id: poId }, body: { issue: 1, ...body } }) }
}

const poNamed = async (ctx: Parameters<typeof listPurchaseOrders>[0], number: string) => (await listPurchaseOrders(ctx, NOW)).find(item => item.number === number)

test('PO belum diproses dihapus tanpa alasan dan tanpa password', async () => {
  const { superadminCtx } = await packingSetup()
  const fresh = await poNamed(superadminCtx, UNPROCESSED)
  assert.ok(fresh)
  const { remove } = await removerFor(fresh.id)
  assert.equal((await remove({})).status, 204)
  assert.equal(await poNamed(superadminCtx, UNPROCESSED), undefined)
  const [closure] = await closuresOf(UNPROCESSED)
  assert.deepEqual([closure?.kind, closure?.jobId, closure?.reason, closure?.issue, closure?.restoredAt], ['hapus', null, null, 1, null])
})

test('PO sudah diproses minta alasan, lalu password', async () => {
  const { po, superadminCtx } = await packingSetup()
  const { cookie, remove } = await removerFor(po.id)
  assert.equal(await errorMessage(await remove({})), 'Isi alasan minimal 3 karakter.')
  assert.equal(await errorMessage(await remove({ reason: ' ab ' })), 'Isi alasan minimal 3 karakter.')
  assert.equal(await errorCode(await remove({ reason: 'salah qty' })), 'STEP_UP_REQUIRED')
  assert.ok(await poNamed(superadminCtx, po.number))
  await confirmStepUp(cookie)
  assert.equal((await remove({ reason: 'salah qty' })).status, 204)
  assert.equal(await poNamed(superadminCtx, po.number), undefined)
  assert.equal(await auditCount('po.deleted'), 1)
})

test('hapus menutup pekerjaan, menyimpan kardus, dan membatalkan pengajuan terbuka', async () => {
  const { admin, superadminCtx, po } = await packingSetup()
  const jobId = await jobIdOf(po.number)
  await requestReprint(admin, po.id, { kind: 'label', from: 2, to: 2, reason: 'label rusak' }, meta, NOW)
  await requestReprint(admin, po.id, { kind: 'batch', reason: 'stiker rusak' }, meta, NOW)
  await deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah qty' }, meta, NOW)
  assert.equal(await jobActivity(jobId), null)
  assert.deepEqual(await cartonStatuses(jobId), { 1: 'siap', 2: 'siap', 3: 'siap' })
  assert.deepEqual(await requestStatuses(jobId), ['label batal', 'batch batal'])
  const [closure] = await closuresOf(po.number)
  assert.deepEqual([closure?.kind, closure?.issue, closure?.reason, closure?.jobId, closure?.total, closure?.order.qty], ['hapus', 1, 'salah qty', jobId, 25, 375])
})

test('kardus yang sedang dipacking menahan hapus dan pesannya menyebut stasiunnya', async () => {
  const { superadminCtx, staff, po, printed } = await packingSetup()
  await openCarton(staff, { text: printed[1]!.barcode! }, meta, NOW)
  await assert.rejects(deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah qty' }, meta, NOW), { message: 'Ada kardus yang sedang dipacking. Tunggu sampai sesi packing selesai. (Kardus 2 di ST-01)' })
  assert.equal(await jobActivity(await jobIdOf(po.number)), true)
})

test('PO di surat jalan tercetak ditolak', async () => {
  const { admin, superadminCtx, po } = await shippingSetup()
  await printShipment(admin, { poIds: [po.id], note: null }, meta, NOW)
  await assert.rejects(deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah qty' }, meta, NOW), { message: 'PO ini ada di surat jalan. Batalkan surat jalannya dulu.' })
})

test('terbitan bertambah sesudah reject, tidak kembali ke 1 saat tabel kerja dibangun ulang, dan hapusnya minta alasan', async () => {
  const { superadminCtx } = await packingSetup()
  const po = await poNamed(superadminCtx, UNPROCESSED)
  assert.ok(po)
  assert.equal(po.issue, 1)
  await recordReject(po.id, superadminCtx.userId)
  const review = await startImport(superadminCtx, 'ean', eanFile([MAXICURE_EAN_ROW]))
  await applyImport(superadminCtx, 'ean', review.id, { note: null }, meta)
  const [again, untouched] = [await poNamed(superadminCtx, UNPROCESSED), await poNamed(superadminCtx, 'PO.001/CNTG/FLEXO/2026')]
  assert.deepEqual([again?.id, again?.issue, untouched?.issue], [po.id, 2, 1])
  await assert.rejects(deletePurchaseOrder(superadminCtx, po.id, { reason: null }, meta, NOW), { message: 'Isi alasan minimal 3 karakter.' })
})

test('Admin tidak bisa menghapus PO', async () => {
  const { adminCookie, po } = await packingSetup()
  assert.equal(await errorCode(await call(deleteRoute, { method: 'DELETE', cookie: adminCookie, params: { id: po.id }, body: { issue: 1, reason: 'coba' } })), 'FORBIDDEN')
})

test('hapus dan cetak label bersamaan: tidak ada pekerjaan aktif yang tertinggal', async () => {
  const { admin, superadminCtx, po } = await packingSetup()
  const jobId = await jobIdOf(po.number)
  const [removed, printed] = await Promise.allSettled([deletePurchaseOrder(superadminCtx, po.id, { reason: 'salah qty' }, meta, NOW), printLabels(admin, po.id, { from: 4, to: 6 }, meta, NOW)])
  assert.equal(removed.status, 'fulfilled', String(removed.status === 'rejected' ? removed.reason : ''))
  assert.equal(await jobActivity(jobId), null)
  assert.equal(Object.keys(await cartonStatuses(jobId)).length, printed.status === 'fulfilled' ? 6 : 3)
})
