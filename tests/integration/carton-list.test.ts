import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cartonIssueText } from '@/domain/po/number'
import type { LotInput } from '@/domain/po/lots'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { cartons } from '@/server/db/schema'
import { newId } from '@/server/security'
import { CARTON_LIST_LIMIT, listCartons, type CartonFilter } from '@/server/services/carton-list-service'
import { deletePurchaseOrder, listPurchaseOrders, rejectPurchaseOrder } from '@/server/services/po-service'
import { printLabels, saveLots } from '@/server/services/production-service'
import { printShipment } from '@/server/services/shipment-service'
import type { AuthContext } from '@/server/sessions'
import { jobIdOf } from '../support/issues'
import { contextOf, packingSetup, PACKING_NOW as NOW, packOne } from '../support/packing'
import { shippingSetup } from '../support/shipping'
import { signedIn } from './flows'
import { createProducer, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000051', ip: '10.0.0.51', userAgent: 'integration-test' }
const LOTS: LotInput[] = [{ producedOn: '2026-11-18', seq: 1, from: 1 }]

const rejectAndPrint = async (superadmin: AuthContext, admin: AuthContext, number: string, issue: number) => {
  const find = async () => (await listPurchaseOrders(superadmin, NOW)).find(item => item.number === number)!
  await rejectPurchaseOrder(superadmin, (await find()).id, { issue, reason: `alasan ke-${issue}`, issued: '2026-11-18', deadline: '2026-12-10', product: null }, meta, NOW)
  const { id } = await find()
  await saveLots(admin, id, LOTS, meta, NOW)
  return (await printLabels(admin, id, { from: 1, to: 1 }, meta, NOW)).stickers[0]!
}

test('scan barcode dari ketiga terbitan menunjukkan terbitan yang benar', async () => {
  const { superadminCtx, admin, staff, po, printed } = await packingSetup({ printTo: 2 })
  await packOne(staff, printed[0]!)
  const second = await rejectAndPrint(superadminCtx, admin, po.number, 1)
  const third = await rejectAndPrint(superadminCtx, admin, po.number, 2)
  const found = async (barcode: string | null) => {
    const { rows, total } = await listCartons(admin, { cari: barcode ?? '' })
    assert.deepEqual([rows.length, total], [1, 1])
    return rows[0]!
  }
  assert.equal(cartonIssueText(await found(third.barcode)), 'Terbitan ke-3 · pernah reject 2 kali')
  const [old, first] = [await found(second.barcode), await found(printed[0]!.barcode)]
  assert.equal(cartonIssueText(old), 'Terbitan ke-2 · sudah di-reject')
  assert.equal(cartonIssueText(first), 'Terbitan ke-1 · sudah di-reject')
  assert.deepEqual([old.rejected, old.status, old.recorded], [{ reason: 'alasan ke-2', at: NOW.toISOString() }, 'Ditarik', false])
  assert.deepEqual([first.status, first.packing?.by, first.recorded, first.code], ['Ditarik', 'Staf Satu', true, printed[0]!.code])
})

test('PO yang belum pernah di-reject tidak menampilkan terbitan, dan barisnya lengkap', async () => {
  const { admin, printed, po, staff } = await packingSetup({ printTo: 1 })
  await packOne(staff, printed[0]!)
  const [row] = (await listCartons(admin, { cari: printed[0]!.barcode ?? '' })).rows
  assert.ok(row)
  assert.equal(cartonIssueText(row), null)
  assert.deepEqual([row.number, row.producer, row.index, row.total, row.product, row.variant, row.qty, row.bn, row.packing?.weightGrams, row.status], [po.number, 'Cantiga', 1, 25, 'Probiomax', '500 ml', 15, 'PX/2/261117-01', 12550, 'Selesai packing'])
})

test('cari nomor PO, produk, kode internal, dan barcode; PO dihapus tidak tampil', async () => {
  const { superadminCtx, admin, po, po2, printed, printed2 } = await shippingSetup()
  const totals = async (cari: string) => (await listCartons(admin, { cari })).total
  assert.deepEqual([await totals(po.number.toLowerCase()), await totals('probiomax'), await totals('CNTG-26-0001-001'), await totals('cntg260001001'), await totals(printed[0]!.barcode ?? ''), await totals(po.ean13 ?? '')], [3, 3, 1, 1, 1, 3])
  assert.equal(await totals('100% tidak ada'), 0)
  assert.equal(await totals(printed2[0]!.barcode ?? ''), 1)
  await deletePurchaseOrder(superadminCtx, po2.id, { reason: 'salah unggah' }, meta, NOW)
  assert.equal(await totals(printed2[0]!.barcode ?? ''), 0)
  assert.deepEqual((await listCartons(admin, {})).numbers, [po.number])
})

test('filter PO, status termasuk Siap jalan dan Ditarik, serta berat', async () => {
  const { superadminCtx, admin, po, po2 } = await shippingSetup()
  const total = async (filter: CartonFilter) => (await listCartons(admin, filter)).total
  assert.deepEqual([await total({}), await total({ po: po2.number }), await total({ status: 'siap' }), await total({ status: 'selesai' }), await total({ status: 'siap-jalan' })], [8, 5, 1, 7, 0])
  await printShipment(admin, { poIds: [po2.id], note: null }, meta, NOW)
  assert.deepEqual([await total({ status: 'selesai' }), await total({ status: 'siap-jalan' }), await total({ status: 'terkirim' })], [2, 5, 0])
  await rejectPurchaseOrder(superadminCtx, po.id, { issue: 1, reason: 'barang ditarik', issued: '2026-11-18', deadline: '2026-12-10', product: null }, meta, NOW)
  assert.deepEqual([await total({ status: 'ditarik' }), await total({ status: 'packing' })], [3, 0])
  await db().update(cartons).set({ weightCheck: 'menyimpang' }).where(undefined).limit(2)
  assert.deepEqual([await total({ berat: 'menyimpang' }), await total({ berat: 'manual' })], [2, 0])
})

test('lebih dari 500 kardus: 500 baris dan total yang benar', async () => {
  const { admin, po } = await packingSetup({ printTo: 3 })
  const jobId = await jobIdOf(po.number)
  await db()
    .insert(cartons)
    .values(Array.from({ length: 500 }, (_, offset) => ({ id: newId(), jobId, index: 100 + offset, code: `UJI-${offset}`, createdAt: NOW })))
  const page = await listCartons(admin, {})
  assert.deepEqual([CARTON_LIST_LIMIT, page.rows.length, page.total], [500, 500, 503])
})

test('Admin hanya melihat produsennya, Superadmin bisa menyaring produsen, Staf ditolak', async () => {
  const { superadminCtx, cantigaId, staff } = await packingSetup({ printTo: 1 })
  const otherId = await createProducer('LAIN', 'Produsen Lain', 'active', { manufacturerNo: 9 })
  const other = await contextOf((await signedIn('admin', 'Admin Lain', otherId)).cookie)
  assert.deepEqual([(await listCartons(other, {})).total, (await listCartons(other, { produsen: cantigaId })).total], [0, 0])
  const all = await listCartons(superadminCtx, {})
  assert.deepEqual([all.total, all.producers.map(producer => producer.name)], [1, ['Cantiga', 'Produsen Lain']])
  assert.deepEqual([(await listCartons(superadminCtx, { produsen: cantigaId })).total, (await listCartons(superadminCtx, { produsen: otherId })).total], [1, 0])
  await assert.rejects(listCartons(staff, {}), { code: 'FORBIDDEN' })
})
