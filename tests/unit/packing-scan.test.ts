import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyScan, dashedCartonCode, matchTypedPo, parseManualEntry } from '@/domain/packing/scan'

test('jenis scan: NOMOR PO, BARCODE KARDUS, EAN produk, kode kardus, dan lainnya', () => {
  assert.deepEqual(classifyScan(' 12739991701874 '), { kind: 'carton-barcode', barcode: '12739991701874' })
  assert.deepEqual(classifyScan(']C012739991701874'), { kind: 'carton-barcode', barcode: '12739991701874' })
  assert.deepEqual(classifyScan(']C012 7399 9170 1874'), { kind: 'carton-barcode', barcode: '12739991701874' })
  assert.deepEqual(classifyScan('8992005050024'), { kind: 'product', ean13: '8992005050024' })
  assert.deepEqual(classifyScan('cntg-26-0020-003'), { kind: 'carton-code', code: 'CNTG-26-0020-003' })
  assert.deepEqual(classifyScan('CNTG260020003'), { kind: 'carton-code', code: 'CNTG-26-0020-003' })
  assert.deepEqual(classifyScan('PO0018CNTGFLEXO2026'), { kind: 'po', text: 'PO0018CNTGFLEXO2026' })
  assert.deepEqual(classifyScan('po.0018/cntg/flexo/2026'), { kind: 'po', text: 'po.0018/cntg/flexo/2026' })
  assert.deepEqual(classifyScan('0047'), { kind: 'po', text: '0047' })
  assert.deepEqual(classifyScan('halo'), { kind: 'other', text: 'halo' })
})

test('ketik manual: satu kolom nomor PO dengan pesan prototipe', () => {
  assert.deepEqual(parseManualEntry(''), { error: 'Ketik nomor PO.' })
  assert.deepEqual(parseManualEntry('12 7399 9170 1874'), { kind: 'carton-barcode', barcode: '12739991701874' })
  assert.deepEqual(parseManualEntry('2000201000036'), { error: 'Ini bukan barcode NOMER PO di label kardus.' })
  assert.deepEqual(parseManualEntry('12345'), { error: 'Ini bukan barcode NOMER PO di label kardus.' })
  assert.deepEqual(parseManualEntry('CNTG-26-0020-003'), { kind: 'carton-code', code: 'CNTG-26-0020-003' })
  assert.deepEqual(parseManualEntry('0020'), { kind: 'po', number: '0020' })
  assert.deepEqual(parseManualEntry('PO.0020/CNTG/FLEXO/2026'), { kind: 'po', number: 'PO.0020/CNTG/FLEXO/2026' })
})

test('nomor PO dicocokkan lewat teks barcode NOMOR PO, nomor lengkap, atau nomor seri', () => {
  const orders = [{ number: 'PO.0020/CNTG/FLEXO/2025' }, { number: 'PO.0020/CNTG/FLEXO/2026' }, { number: 'PO.003/CNTG/FLEXO/2026' }]
  assert.deepEqual(matchTypedPo('PO0020CNTGFLEXO2026', orders), { order: orders[1] })
  assert.deepEqual(matchTypedPo('po.0020/cntg/flexo/2026', orders), { order: orders[1] })
  assert.deepEqual(matchTypedPo('3', orders), { order: orders[2] })
  assert.deepEqual(matchTypedPo('0020', orders), { error: 'Ada 2 PO bernomor 0020. Ketik nomor PO lengkap.' })
  assert.deepEqual(matchTypedPo('0099', orders), { error: 'PO 0099 tidak ditemukan atau labelnya belum disiapkan admin.' })
})

test('awalan AIM dari scanner dibuang untuk semua jenis scan', () => {
  assert.deepEqual(classifyScan(']C0PO0018CNTGFLEXO2026'), { kind: 'po', text: 'PO0018CNTGFLEXO2026' })
  assert.deepEqual(classifyScan(']E08992005050024'), { kind: 'product', ean13: '8992005050024' })
  assert.deepEqual(classifyScan(']c1CNTG-26-0020-003'), { kind: 'carton-code', code: 'CNTG-26-0020-003' })
  assert.deepEqual(parseManualEntry(']C0PO0020CNTGFLEXO2026'), { kind: 'po', number: 'PO0020CNTGFLEXO2026' })
  assert.deepEqual(parseManualEntry(' ]C012 7399 9170 1874 '), { kind: 'carton-barcode', barcode: '12739991701874' })
})

test('kode kardus terbaca dengan dan tanpa akhiran terbitan', () => {
  assert.equal(dashedCartonCode('cntg 26 0047 001'), 'CNTG-26-0047-001')
  assert.equal(dashedCartonCode('CNTG-26-0047-001-2'), 'CNTG-26-0047-001-2')
  assert.equal(dashedCartonCode('CNTG-26-0047-001-12'), 'CNTG-26-0047-001-12')
  assert.equal(dashedCartonCode('CNTG-26-0047-001-0'), null)
})
