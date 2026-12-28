import { test } from 'node:test'
import assert from 'node:assert/strict'
import { barcodePath, boxDimensionText, stickerBarcodes, stickerPages, weightCell } from '@/app/po/sticker-logic'
import type { StickerData } from '@/server/services/production-service'

const sticker = (index: number): StickerData => ({
  index,
  total: 25,
  code: `CNTG-26-0001-00${index}`,
  number: 'PO.001/CNTG/FLEXO/2026',
  product: 'Probiomax',
  variant: '500 ml',
  qty: 15,
  box: 'L',
  ean13: '8992005050024',
  bn: 'PX/2/261117-01',
  ed: '17/11/28',
  producerLabel: 'CANTIGA',
  barcode: '12739991701874',
  weightGrams: 12550,
})

test('setiap kardus menjadi dua halaman: FULFILLMENT dulu, lalu PRODUKSI', () => {
  const pages = stickerPages([sticker(1), sticker(2)])
  assert.deepEqual(
    pages.map(page => `${page.sticker.index}-${page.kind}`),
    ['1-FULFILLMENT', '1-PRODUKSI', '2-FULFILLMENT', '2-PRODUKSI'],
  )
})

test('batang EAN-13 digambar sebagai satu path per modul hitam yang berurutan', () => {
  assert.equal(barcodePath('1011000'), 'M0 0h1v100h-1zM2 0h2v100h-2z')
})

const sample: StickerData = { ...sticker(1), total: 1, number: 'PO.0018/CNTG/FLEXO/2026', product: 'Amino Grow', ean13: '8991004050011', bn: 'AG/2/261201-01', ed: '01/12/28' }

test('teks KARDUS YANG DIPAKAI memakai ukuran kardus', () => {
  assert.equal(boxDimensionText('L'), 'L = Panjang 36 cm x Lebar 21,5 cm x Tinggi 20 cm')
  assert.equal(boxDimensionText('XL'), 'XL = Panjang 46 cm x Lebar 26 cm x Tinggi 28 cm')
  assert.equal(boxDimensionText('Logisto'), 'Logisto = Panjang 31,5 cm x Lebar 22 cm x Tinggi 9 cm')
  assert.equal(boxDimensionText(null), null)
})

test('stiker v5: FULFILLMENT memuat EAN produk, PRODUKSI memuat BARCODE KARDUS, keduanya barcode NOMOR PO', () => {
  assert.deepEqual(stickerBarcodes(sample, 'FULFILLMENT'), { po: 'PO0018CNTGFLEXO2026', product: '8991004050011', carton: null })
  assert.deepEqual(stickerBarcodes(sample, 'PRODUKSI'), { po: 'PO0018CNTGFLEXO2026', product: null, carton: '12739991701874' })
  assert.equal(stickerBarcodes({ ...sample, number: 'PO.ABC/CNTG' }, 'PRODUKSI').po, null)
})

test('sel BERAT KARDUS: angka kg tebal di tengah, atau kosong berakhiran kg', () => {
  assert.deepEqual(weightCell(12550), { className: 'ol-r ol-h5 ol-v ol-weight has-kg', text: '12,55 kg' })
  assert.deepEqual(weightCell(null), { className: 'ol-r ol-h5 ol-v ol-weight is-manual', text: 'kg' })
})
