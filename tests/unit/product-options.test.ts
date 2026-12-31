import { test } from 'node:test'
import assert from 'node:assert/strict'
import { perBoxTitle, productOptions, type CatalogProduct } from '@/domain/po/product-options'
import { EARLIER_PRODUCTS, KIHK_PRODUCTS, LOGISTO_PRODUCTS } from '../support/logisto'

const carton = (code: string | null, size: string): Pick<CatalogProduct, 'perBox' | 'box'> => {
  if (code === 'FB' || size === '25 ml') return { perBox: 270, box: 'Kardus L' }
  if (size === '100 ml') return { perBox: 168, box: 'Kardus XL' }
  if (size === '250 ml') return { perBox: 28, box: 'Kardus L' }
  return { perBox: null, box: null }
}

const catalog: CatalogProduct[] = [...EARLIER_PRODUCTS, ...KIHK_PRODUCTS, ...LOGISTO_PRODUCTS].map(({ ean13, code, name, size }) => ({ ean13, code, name, size, ...carton(code, size) }))

const named = (manufacturerNo: number | null, name: string, size: string, keep: string | null = null) => productOptions(catalog, manufacturerNo, keep).filter(option => option.name === name && option.size === size)

test('Buat PO Logisto: 39 produk Logisto muncul, masing-masing sekali, dengan isi kardus Logisto', () => {
  const options = productOptions(catalog, 8, null)
  assert.equal(options.filter(option => option.ean13.startsWith('8998')).length, 39)
  for (const product of LOGISTO_PRODUCTS) {
    const found = named(8, product.name, product.size)
    assert.deepEqual(found.map(option => [option.ean13, option.disabledReason]), [[product.ean13, null]], `${product.name} ${product.size}`)
  }
  assert.deepEqual(options.filter(option => option.code === 'EEMC' && option.size === '25 ml').map(option => [option.ean13, option.perBox]), [['8998039002558', 117]])
  assert.equal(named(8, 'FishBond', '10 gr')[0]?.label, 'FishBond 10 gr · 8998018001039 (isi kardus 117 · Kardus Logisto)')
  assert.equal(named(8, 'GreenMed', '100 ml')[0]?.label, 'GreenMed 100 ml · 8998054010033 (isi kardus 168 · Kardus XL)')
})

test('Buat PO vendor lain: FishBond muncul sekali dengan barcode lama dan isi 03B', () => {
  for (const manufacturerNo of [1, 2, null]) {
    assert.deepEqual(named(manufacturerNo, 'FishBond', '10 gr').map(option => [option.ean13, option.perBox, option.box]), [['8991018001030', 270, 'Kardus L']])
    assert.equal(productOptions(catalog, manufacturerNo, null).some(option => option.ean13.startsWith('8998')), false)
  }
})

test('barcode yang sudah dipakai PO tetap ada di pilihan saat PO itu diubah', () => {
  assert.deepEqual(named(8, 'FishBond', '10 gr', '8991018001030').map(option => [option.ean13, option.perBox]), [['8991018001030', 117], ['8998018001039', 117]])
  assert.deepEqual(named(2, 'FishBond', '10 gr', '8998018001039').map(option => [option.ean13, option.perBox]), [['8991018001030', 270], ['8998018001039', 270]])
  assert.equal(productOptions(catalog, 2, '8999999999999').length, productOptions(catalog, 2, null).length)
})

test('alasan produk belum bisa dipilih', () => {
  const only = (product: Partial<CatalogProduct>) => productOptions([{ ean13: '8991001010018', code: 'MO', name: 'Max Oil', size: '100 ml', perBox: 90, box: 'Kardus XL', ...product }], 2, null)[0]
  assert.equal(only({})?.disabledReason, null)
  assert.equal(only({ code: null })?.disabledReason, 'Kode produk Max Oil 100 ml belum ada di daftar Kode Produk.')
  assert.equal(only({ perBox: null, box: null })?.disabledReason, 'Isi per kardus Max Oil 100 ml belum ada di Standar Kardus 03B.')
  assert.equal(only({ perBox: null, box: null })?.label, 'Max Oil 100 ml · 8991001010018 (isi kardus belum ada di 03B)')
  assert.equal(only({ name: 'Maggot Oil' })?.disabledReason, 'Bahan baku tidak masuk alur kardus.')
})

test('judul isi per kardus menyebut sumbernya', () => {
  assert.equal(perBoxTitle('Kardus Logisto'), 'Isi per kardus (Logisto)')
  assert.equal(perBoxTitle('Kardus XL'), 'Isi per kardus (03B)')
  assert.equal(perBoxTitle(null), 'Isi per kardus (03B)')
})
