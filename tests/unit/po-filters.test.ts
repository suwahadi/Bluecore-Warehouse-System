import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterPos, poFilterChips, poSearchText, poTotals, sortFromValue } from '@/app/po/po-filters'
import type { PoListItem } from '@/server/services/po-service'

const po = (overrides: Partial<PoListItem>): PoListItem => ({
  id: 'id',
  producer: { id: 'cntg', code: 'CNTG', name: 'Cantiga' },
  no: 1,
  issue: 1, number: 'PO.001/CNTG/FLEXO/2026',
  origin: 'file',
  planned: '',
  issued: '2026-11-17',
  deadline: '2026-11-20',
  product: 'Probiomax',
  variant: '500 ml',
  code: 'PX',
  sku: '',
  ean13: '8992005050024',
  qty: 375,
  perBox: 15,
  box: 'Kardus L',
  cartons: { full: 25, rest: 0, total: 25 },
  cartonsDone: 0,
  cartonsLeft: 25,
  status: 'Baru',
  notes: [],
  late: false,
  producing: false,
  reprintOk: false,
  ...overrides,
})

test('filter status, deadline, dan produsen, serta total yang mengikuti filter', () => {
  const items = [po({ status: 'Terlambat', qty: 375, cartons: { full: 25, rest: 0, total: 25 } }), po({ status: 'Baru', qty: 400, cartons: { full: 26, rest: 10, total: 27 }, deadline: '2026-12-01' })]
  assert.equal(filterPos(items, { producerId: '', deadline: '', status: 'Terlambat' }).length, 1)
  assert.equal(filterPos(items, { producerId: '', deadline: '2026-12-01', status: '' }).length, 1)
  assert.equal(filterPos(items, { producerId: 'lain', deadline: '', status: '' }).length, 0)
  assert.equal(poTotals(items), '775 pcs · 52 kardus (1 tidak penuh)')
  assert.equal(poTotals([po({ qty: 1250, cartons: { full: 84, rest: 0, total: 84 } })]), '1.250 pcs · 84 kardus')
})

test('pilihan urutan dan teks pencarian PO', () => {
  assert.deepEqual(sortFromValue('deadline-asc'), { key: 'deadline', direction: 'asc' })
  assert.equal(poSearchText(po({})), 'PO.001/CNTG/FLEXO/2026 Probiomax 500 ml PX 8992005050024 Cantiga')
})

test('chip filter Daftar PO', () => {
  assert.deepEqual(poFilterChips({ producerName: 'Cantiga', deadline: '2026-12-02', status: 'Siap packing' }), [
    { key: 'producer', label: 'Produsen: Cantiga' },
    { key: 'deadline', label: 'Deadline: 2 Des 2026' },
    { key: 'status', label: 'Status: Siap packing' },
  ])
  assert.deepEqual(poFilterChips({ producerName: '', deadline: '', status: '' }), [])
})
