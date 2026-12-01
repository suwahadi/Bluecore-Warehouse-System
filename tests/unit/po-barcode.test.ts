import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cartonBarcode14, cartonBarcodeKey, code128Bars, code128DigitBars, code128Values, ean13Bars, parseCartonBarcode14, poBarcodeText, spacedCartonBarcode } from '@/domain/po/barcode'

test('pola batang EAN-13 berisi 95 modul dan menolak angka cek salah', () => {
  assert.equal(ean13Bars('8991001010018')?.length, 95)
  assert.equal(ean13Bars('8991001010017'), null)
})

test('teks barcode NOMOR PO: huruf besar tanpa tanda baca', () => {
  assert.equal(poBarcodeText('PO.0018/CNTG/FLEXO/2026'), 'PO0018CNTGFLEXO2026')
})

test('Code 128 nomor PO: start B, angka di akhir pindah ke set C, checksum mod 103', () => {
  assert.deepEqual(code128Values('PO0018CNTGFLEXO2026'), [104, 48, 47, 16, 16, 17, 24, 35, 46, 52, 39, 38, 44, 37, 56, 47, 99, 20, 26, 53])
  assert.equal(code128Bars('PO0018CNTGFLEXO2026')?.length, 233)
  assert.ok(code128Bars('PO0018CNTGFLEXO2026')?.startsWith('11010010000'))
  assert.ok(code128Bars('PO0018CNTGFLEXO2026')?.endsWith('1100011101011'))
})

test('Code 128 nomor PO tidak bisa dibuat bila tidak diakhiri angka atau lebih dari 32 karakter', () => {
  assert.equal(code128Bars('POCNTG'), null)
  assert.equal(code128Bars(`PO${'1'.repeat(31)}`), null)
})

test('Code 128 set C untuk BARCODE KARDUS 14 digit', () => {
  assert.equal(code128DigitBars('12739991701874')?.length, 112)
  assert.ok(code128DigitBars('12739991701874')?.startsWith('11010011100'))
  assert.equal(code128DigitBars('1273999170187'), null)
})

test('BARCODE KARDUS 14 digit sama dengan prototipe', () => {
  assert.equal(cartonBarcode14({ manufacturerNo: 2, serial: 18, issuedYear: '2026', batch: 1, index: 1 }), '12739991701874')
  assert.equal(cartonBarcode14({ manufacturerNo: 2, serial: 52, issuedYear: '2026', batch: 1, index: 1 }), '12402693701878')
  assert.equal(cartonBarcode14({ manufacturerNo: 4, serial: 1, issuedYear: '2026', batch: 1, index: 25 }), '14206732438590')
  assert.deepEqual(parseCartonBarcode14('12739991701874'), { pp: 12, yy: '26', serial: 18, batch: 1, index: 1 })
  assert.equal(parseCartonBarcode14('12739991701875'), null)
  assert.equal(parseCartonBarcode14('20739991701874'), null)
  assert.equal(spacedCartonBarcode('12739991701874'), '12 7399 9170 1874')
  assert.equal(cartonBarcodeKey(']C012 7399 9170 1874'), '12739991701874')
  assert.throws(() => cartonBarcode14({ manufacturerNo: 2, serial: 18, issuedYear: '2026', batch: 1, index: 1000 }), /Kode kardus belum bisa dibuat. Periksa produsen, nomor PO, tanggal terbit, dan BN./)
})
