import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cartonCode, cartonCodeClashes, cartonTotals, pcsInCarton } from '@/domain/po/cartons'

test('kode kardus, total, dan isi kardus terakhir', () => {
  assert.equal(cartonCode('CNTG', 2026, 'PO.0020/CNTG/FLEXO/2026', 3), 'CNTG-26-0020-003')
  assert.throws(() => cartonCode('CNTG', null, 'PO.0020/CNTG/FLEXO/2026', 1), /Kode kardus belum bisa dibuat/)
  assert.deepEqual(cartonTotals(375, 15), { full: 25, rest: 0, total: 25 })
  assert.deepEqual(cartonTotals(400, 15), { full: 26, rest: 10, total: 27 })
  assert.equal(pcsInCarton(400, 15, 27), 10)
  assert.equal(pcsInCarton(400, 15, 1), 15)
})

test('kode kardus memakai akhiran mulai angka 2', () => {
  assert.equal(cartonCode('CNTG', 2026, 'PO.0047/CNTG/FLEXO/2026', 1), 'CNTG-26-0047-001')
  assert.equal(cartonCode('CNTG', 2026, 'PO.0047/CNTG/FLEXO/2026', 1, 1), 'CNTG-26-0047-001')
  assert.equal(cartonCode('CNTG', 2026, 'PO.0047/CNTG/FLEXO/2026', 1, 2), 'CNTG-26-0047-001-2')
})

test('dua nomor PO satu produsen dan satu tahun yang menghasilkan kode kardus sama', () => {
  const orders = [
    { producerId: 'c', number: 'PO.0020/CNTG/FLEXO/2026', issued: '2026-11-01' },
    { producerId: 'c', number: 'PO.020/CNTG/FLEXO/2026', issued: '2026-11-20' },
    { producerId: 'c', number: 'PO.020/CNTG/FLEXO/2027', issued: '2027-01-02' },
    { producerId: 't', number: 'PO.020/TBBS/FLEXO/2026', issued: '2026-11-01' },
    { producerId: 'c', number: 'SURAT-20', issued: '2026-11-01' },
  ]
  assert.deepEqual(cartonCodeClashes(orders), ['Nomor PO.0020/CNTG/FLEXO/2026 dan PO.020/CNTG/FLEXO/2026 menghasilkan kode kardus yang sama'])
})

test('PO 2026 yang terbit Januari 2027 tidak bentrok dengan PO 2027 bernomor urut sama', () => {
  const orders = [
    { producerId: 'c', number: 'PO.0047/CNTG/FLEXO/2026', issued: '2027-01-05' },
    { producerId: 'c', number: 'PO.0047/CNTG/FLEXO/2027', issued: '2027-01-06' },
  ]
  assert.deepEqual(cartonCodeClashes(orders), [])
})
