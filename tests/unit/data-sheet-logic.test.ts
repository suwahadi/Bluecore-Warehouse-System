import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampWidth, fitWidths, headingMinWidth, nextSort, pinRows, readStored, sameKeys, sortRows, visibleColumns, writeStored } from '@/components/workspace/data-sheet-logic'

test('klik kolom: urut naik, lalu turun, lalu kembali naik', () => {
  assert.deepEqual(nextSort(null, 'status'), { key: 'status', direction: 'asc' })
  assert.deepEqual(nextSort({ key: 'status', direction: 'asc' }, 'status'), { key: 'status', direction: 'desc' })
  assert.deepEqual(nextSort({ key: 'status', direction: 'desc' }, 'status'), { key: 'status', direction: 'asc' })
  assert.deepEqual(nextSort({ key: 'status', direction: 'desc' }, 'nama'), { key: 'nama', direction: 'asc' })
})

test('urutan angka dan teks seperti prototipe: angka numerik, teks id dengan angka alami', () => {
  const rows = [{ name: 'PO.0010' }, { name: 'PO.002' }, { name: 'PO.001' }]
  assert.deepEqual(
    sortRows(rows, row => row.name, 'asc').map(row => row.name),
    ['PO.001', 'PO.002', 'PO.0010'],
  )
  assert.deepEqual(
    sortRows([{ n: 10 }, { n: 2 }, { n: 33 }], row => row.n, 'desc').map(row => row.n),
    [33, 10, 2],
  )
})

test('lebar kolom dibatasi 56 sampai 640 px', () => {
  assert.equal(clampWidth(10), 56)
  assert.equal(clampWidth(700), 640)
  assert.equal(clampWidth(200), 200)
})

test('kolom bawaan tersembunyi dan kolom yang diurutkan selalu tampil', () => {
  const keys = ['status', 'no', 'number', 'producer', 'planned', 'issued', 'deadline', 'product', 'variant', 'code', 'sku', 'ean13', 'qty', 'perBox', 'cartons', 'packed', 'left', 'barcode']
  assert.equal(visibleColumns(keys, ['planned', 'sku', 'left'], null).length, 15)
  assert.ok(visibleColumns(keys, ['planned', 'sku', 'left'], 'planned').includes('planned'))
  assert.deepEqual(visibleColumns(['a', 'b'], ['a', 'b'], null), ['a', 'b'])
})

test('penyimpanan browser yang tidak tersedia memberi null tanpa galat', () => {
  assert.equal(readStored('bluecore-uji'), null)
  writeStored('bluecore-uji', [1, 2])
})

test('baris yang disematkan tampil di atas dengan urutan tetap', () => {
  assert.deepEqual(pinRows([1, 2, 3, 4], value => value % 2 === 0), [2, 4, 1, 3])
  assert.deepEqual(pinRows([1, 2], undefined), [1, 2])
  assert.deepEqual([sameKeys(['a', 'b'], ['b', 'a']), sameKeys(['a'], ['a', 'b'])], [true, false])
})

test('lebar minimum kolom = kata terpanjang di judul + ikon urut dan padding, dibulatkan ke atas', () => {
  const measure = (word: string): number => word.length * 7.5
  assert.equal(headingMinWidth('Kardus selesai', measure, 34), 87)
  assert.equal(headingMinWidth('  Kode   produk ', measure, 34), 79)
  assert.equal(headingMinWidth('No', measure, 16), 31)
  assert.equal(headingMinWidth('', measure, 16), 16)
})

test('lebar tampil tidak lebih sempit dari minimum judulnya; kolom yang lebih lebar dibiarkan', () => {
  assert.deepEqual(fitWidths([57, 120, 56], [87, 70, 0]), [87, 120, 56])
  assert.deepEqual(fitWidths([57, 120], []), [57, 120])
})
