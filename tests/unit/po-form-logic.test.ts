import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digitsOnly, vendorOptions, withProducer } from '@/app/po/po-form-logic'
import type { PoFormOptions } from '@/server/services/po-service'

test('isian angka di formulir PO hanya menerima angka', () => {
  assert.equal(digitsOnly('2a1-'), '21')
})

const vendors: Pick<PoFormOptions, 'producers' | 'products'> = {
  producers: [
    { id: 'cantiga', code: 'CNTG', name: 'Cantiga', manufacturerNo: 2 },
    { id: 'logisto', code: 'LGST', name: 'Logisto', manufacturerNo: 8 },
  ],
  products: [
    { ean13: '8991018001030', name: 'FishBond', size: '10 gr', code: 'FB', perBox: 270, box: 'Kardus L' },
    { ean13: '8998018001039', name: 'FishBond', size: '10 gr', code: 'FB', perBox: 270, box: 'Kardus L' },
  ],
}

test('pilihan produk mengikuti produsen: kosong sebelum produsen dipilih', () => {
  const offered = (producerId: string, usedEan13: string | null = null) => vendorOptions(vendors, producerId, usedEan13).map(option => [option.ean13, option.perBox])
  assert.deepEqual(offered(''), [])
  assert.deepEqual(offered('cantiga'), [['8991018001030', 270]])
  assert.deepEqual(offered('logisto'), [['8998018001039', 117]])
  assert.deepEqual(offered('logisto', '8991018001030'), [['8991018001030', 117], ['8998018001039', 117]])
  assert.deepEqual(offered('produsen-nonaktif'), [['8991018001030', 270]])
})

test('mengganti produsen mengosongkan produk dan memakai saran nomor produsen itu', () => {
  const input = { producerId: 'cantiga', number: 'PO.0053/CNTG/FLEXO/2026', issued: '2026-12-28', planned: '', deadline: '2027-01-11', ean13: '8991018001030', qty: 540 }
  assert.deepEqual(withProducer(input, 'logisto', { logisto: 'PO.0001/LGST/FLEXO/2026' }), { ...input, producerId: 'logisto', number: 'PO.0001/LGST/FLEXO/2026', ean13: '' })
  assert.deepEqual(withProducer(input, '', {}), { ...input, producerId: '', number: '', ean13: '' })
})
