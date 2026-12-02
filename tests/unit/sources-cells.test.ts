import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellDate, cellInteger, cellText, cellWeight, ean13From, normalizeName, normalizeSize } from '@/domain/sources/cells'

test('angka sel dari file asli dibaca sebagai bilangan bulat', () => {
  assert.equal(cellInteger(15), 15)
  assert.equal(cellInteger('15.0'), 15)
  assert.equal(cellInteger('1.250'), 1250)
  assert.equal(cellInteger(5.159090909), null)
  assert.equal(cellInteger('Perlu konfirmasi'), null)
  assert.equal(cellInteger(null), null)
})

test('teks sel: angka bulat tanpa .0 dan teks di-trim', () => {
  assert.equal(cellText(1), '1')
  assert.equal(cellText(' Max Oil '), 'Max Oil')
  assert.equal(cellText(null), '')
})

test('tanggal: nomor seri Excel, teks D-M-YYYY, kosong, dan rusak', () => {
  assert.equal(cellDate(46343), '2026-11-17')
  assert.equal(cellDate('20-11-2026'), '2026-11-20')
  assert.equal(cellDate('16/11/2026'), '2026-11-16')
  assert.equal(cellDate('2026-11-17T00:00:00'), '2026-11-17')
  assert.equal(cellDate('-'), '')
  assert.equal(cellDate(null), '')
  assert.equal(cellDate('31/02/2026'), null)
})

test('ukuran dinormalisasi seperti prototipe', () => {
  assert.equal(normalizeSize('1 L (1000 ml)'), '1000ml')
  assert.equal(normalizeSize('25 ml ("Fliptop 30ml")'), '25ml')
  assert.equal(normalizeSize('1 Kg'), '1000gr')
  assert.equal(normalizeSize('55 gr'), '55gr')
  assert.equal(normalizeSize('10 g'), '10gr')
})

test('nama dinormalisasi tanpa spasi dan tanda baca', () => {
  assert.equal(normalizeName('AquaCure-Pro'), 'aquacurepro')
  assert.equal(normalizeName(' Max Oil '), 'maxoil')
})

test('barcode bertanda hubung menjadi EAN-13 yang sah', () => {
  assert.equal(ean13From('899-1-004-1000-1'), '8991004100013')
  assert.equal(ean13From('899-1-004-0500-11'), '8991004050011')
  assert.equal(ean13From('8991004050012'), null)
  assert.equal(ean13From('899-1-004'), null)
})

test('berat kardus: angka kg, angka gram, teks bersatuan, koma, dan di luar 0,05–60 kg', () => {
  assert.deepEqual(cellWeight(12.55), { kind: 'berat', grams: 12550 })
  assert.deepEqual(cellWeight(12550), { kind: 'berat', grams: 12550 })
  assert.deepEqual(cellWeight('12,55 kg'), { kind: 'berat', grams: 12550 })
  assert.deepEqual(cellWeight('12.55'), { kind: 'berat', grams: 12550 })
  assert.deepEqual(cellWeight('12.550 g'), { kind: 'berat', grams: 12550 })
  assert.deepEqual(cellWeight('12550'), { kind: 'di-luar', text: '12550' })
  assert.deepEqual(cellWeight(0.04), { kind: 'di-luar', text: '0.04' })
  assert.deepEqual([cellWeight(null), cellWeight(''), cellWeight('-'), cellWeight(0)], [{ kind: 'kosong' }, { kind: 'kosong' }, { kind: 'kosong' }, { kind: 'kosong' }])
})
