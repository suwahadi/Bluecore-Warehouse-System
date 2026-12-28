import { test } from 'node:test'
import assert from 'node:assert/strict'
import { issueText, labelYearOf, numberKeyOf, poNumberKey } from '@/domain/po/number'

test('nomor yang hanya beda nol di depan, huruf, atau titik berkunci sama', () => {
  for (const number of ['PO.0047/CNTG/FLEXO/2026', 'PO.047/cntg/flexo/2026', 'po 47/CNTG/FLEXO/2026', ' PO.0047/CNTG/FLEXO/2026 ']) assert.equal(poNumberKey(number), 'PO.47/CNTG/FLEXO/2026')
  assert.notEqual(poNumberKey('PO.047/CNTG/FLEXO/2026'), poNumberKey('PO.047/CNTG/FLEXO/2027'))
  assert.notEqual(poNumberKey('PO.047/CNTG/FLEXO/2026'), poNumberKey('PO.470/CNTG/FLEXO/2026'))
  assert.equal(poNumberKey('Surat-20'), 'SURAT-20')
})

test('kunci nomor PO memuat produsennya', () => assert.equal(numberKeyOf({ producerId: 'p1', number: 'po.047/CNTG' }), 'p1:PO.47/CNTG'))

test('tahun label dari nomor PO, dan dari tanggal terbit bila nomor tidak memuat tahun', () => {
  assert.equal(labelYearOf('PO.0047/CNTG/FLEXO/2027', '2026-12-28'), 2027)
  assert.equal(labelYearOf('PO.0047/CNTG', '2026-12-28'), 2026)
  assert.equal(labelYearOf('PO.0047/CNTG', ''), null)
})

test('keterangan terbitan hanya mulai terbitan ke-2', () => assert.deepEqual([issueText(1), issueText(2)], [null, 'Terbitan ke-2']))
