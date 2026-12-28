import { test } from 'node:test'
import assert from 'node:assert/strict'
import { numberKeyOf } from '@/domain/po/number'
import { guardRestored, type OrderClosures } from '@/domain/sources/closed-orders'
import type { StoredOrder } from '@/domain/sources/types'

const order = (number: string, qty: number): StoredOrder => ({ producerId: 'cantiga', no: 1, number, planned: '', issued: '2026-11-17', deadline: '2026-11-26', product: 'Probiomax', variant: '500 ml', sku: '', qty, fileBox: { perBox: null, box: '' }, origin: 'file' })

const older = order('PO.001/CNTG/FLEXO/2026', 375)
const current = order('PO.001/CNTG/FLEXO/2026', 90)
const newer = order('PO.002/CNTG/FLEXO/2026', 60)
const plain = order('PO.003/CNTG/FLEXO/2026', 30)

const rejectedOnce = (...orders: StoredOrder[]): OrderClosures => new Map(orders.map(item => [numberKeyOf(item), { rejects: 1, deleted: null }]))
const deletedOnce = (item: StoredOrder, rejects = 0): OrderClosures => new Map([[numberKeyOf(item), { rejects, deleted: { number: item.number, order: item } }]])

test('memulihkan versi lama tidak menimpa dan tidak menghilangkan PO yang di-reject', () => {
  const result = guardRestored([older], [current, newer], rejectedOnce(current, newer), false)
  assert.deepEqual(result, { orders: [current, newer], protectedNumbers: [current.number, newer.number], deletedNumbers: [] })
})

test('PO biasa mengikuti versi yang dipulihkan', () => {
  assert.deepEqual(guardRestored([older], [current, plain], new Map(), false), { orders: [older], protectedNumbers: [], deletedNumbers: [] })
})

test('PO yang dihapus tidak ikut dipulihkan kecuali diminta', () => {
  assert.deepEqual(guardRestored([older, plain], [plain], deletedOnce(older), false), { orders: [plain], protectedNumbers: [], deletedNumbers: [older.number] })
  assert.deepEqual(guardRestored([older, plain], [plain], deletedOnce(older), true), { orders: [older, plain], protectedNumbers: [], deletedNumbers: [older.number] })
})

test('PO yang di-reject lalu dihapus dipulihkan dengan data terbitan terakhirnya', () => {
  assert.deepEqual(guardRestored([older], [], deletedOnce(current, 1), true).orders, [current])
})
