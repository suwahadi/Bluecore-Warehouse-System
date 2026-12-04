import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deriveMaster, type ActiveSources } from '@/domain/sources/derive'
import type { StoredOrder } from '@/domain/sources/types'

const producers = [
  { id: 'cantiga', code: 'CNTG', name: 'Cantiga', manufacturerNo: 2 },
  { id: 'tbbs', code: 'TBBS', name: 'PT. Tiga Berkah Bersaudara', manufacturerNo: 4 },
]

const order = (number: string, product: string, variant: string, overrides: Partial<StoredOrder> = {}): StoredOrder => ({
  producerId: 'cantiga',
  no: 1,
  number,
  planned: '',
  issued: '2026-11-17',
  deadline: '2026-11-20',
  product,
  variant,
  sku: '',
  qty: 375,
  fileBox: { perBox: null, box: '' },
  origin: 'file',
  ...overrides,
})

const sources: ActiveSources = {
  codes: [
    { code: 'MO', name: 'Max Oil' },
    { code: 'PX', name: 'Probiomax' },
    { code: 'MXC', name: 'MaxiCure' },
    { code: 'BM', name: 'BlueMed' },
    { code: 'PICU', name: 'Pelet Ikan Cupang' },
    { code: 'PIHKO', name: 'Pelet Ikan Hias Kecil Original' },
  ],
  manufacturers: [
    { m: 2, name: 'Agroboost/Cantiga' },
    { m: 4, name: 'PT. Tiga Berkah Bersaudara' },
  ],
  products: [
    { ean13: '8991002050020', name: 'Probiomax', size: '500 ml', code: null, producerName: 'Cantiga' },
    { ean13: '8992025100075', name: 'Maxicure', size: '1000 ml', code: null, producerName: 'Cantiga' },
    { ean13: '8992009050037', name: 'Blue Med', size: '500 ml', code: null, producerName: 'Cantiga' },
    { ean13: '8994049005541', name: 'Pelet Ikan Cupang', size: '55 gr', code: null, producerName: 'PT. Tiga Bersaudara' },
    { ean13: '8994029005547', name: 'Pelet ikan Hias Kecil Original', size: '55 gr', code: null, producerName: 'PT. Tiga Bersaudara' },
  ],
  cartons: [
    { package: 'Botol Agro', size: '500 ml', perBox: 15, box: 'Kardus L', status: 'Done', users: ['ProbioMax', 'MaxiCure'], layout: '', layer: '', partition: '' },
    { package: 'Botol Agro', size: '1 L (1000 ml)', perBox: 15, box: 'Kardus XL', status: 'Done', users: ['MaxiCure', 'Amino Grow'], layout: '', layer: '', partition: '' },
    { package: 'Botol Zam Zam', size: '55 gr', perBox: 198, box: 'Kardus XL', status: 'Done', users: ['Pelet Ikan Hias Kecil Original'], layout: '', layer: '', partition: '' },
  ],
  orders: [
    order('PO.002/CNTG/FLEXO/2026', 'Probiomax', '500 ml'),
    order('PO.005/CNTG/FLEXO/2026', 'Maxicure', '500 ml'),
    order('PO.0015/CNTG/FLEXO/2026', 'Blue Med', '500 ml'),
    order('PO.001', 'Pelet Ikan Hias', '55 gr', { producerId: 'tbbs', qty: 681, fileBox: { perBox: 132, box: 'Perlu konfirmasi' } }),
    order('PO.002', 'Pelet Ikan Cupang', '55 gr', { producerId: 'tbbs', qty: 682 }),
  ],
}

const derived = deriveMaster(sources, producers)

test('PO yang cocok mendapat EAN, kode, dan isi kardus dari 03B', () => {
  const found = derived.orders.find(item => item.product === 'Probiomax')
  assert.deepEqual([found?.ean13, found?.code, found?.perBox, found?.box, found?.issues], ['8991002050020', 'PX', 15, 'Kardus L', []])
})

test('produk tanpa EAN di master dan produk tanpa baris 03B menjadi Perlu review', () => {
  assert.deepEqual(derived.orders.find(item => item.product === 'Maxicure')?.issues, ['Produk belum cocok dengan master'])
  assert.deepEqual(derived.orders.find(item => item.product === 'Blue Med')?.issues, ['Isi per kardus belum ada di 03B'])
  assert.deepEqual(derived.orders.find(item => item.product === 'Pelet Ikan Cupang')?.issues, ['Isi per kardus belum ada di 03B'])
})

test('alias prototipe Pelet Ikan Hias 55 gr dan perbedaan isi kardus dengan Master PO', () => {
  const found = derived.orders.find(item => item.product === 'Pelet Ikan Hias')
  assert.deepEqual([found?.code, found?.perBox, found?.box], ['PIHKO', 198, 'Kardus XL'])
  assert.deepEqual(derived.boxMismatches, ['PO.001: Master PO menulis 132 per kardus, 03B 198'])
})

test('nama pemakai 03B yang tidak ada di daftar Kode Produk menjadi peringatan', () => {
  assert.ok(derived.warnings.includes('Amino Grow di 03B belum ada di daftar Kode Produk'))
})

test('urutan impor tidak berpengaruh: kode muncul begitu daftar Kode Produk ada', () => {
  assert.equal(
    deriveMaster({ ...sources, codes: [] }, producers).products.every(product => product.code === null),
    true,
  )
  assert.ok(deriveMaster({ ...sources, codes: [] }, producers).warnings.includes('Probiomax 500 ml: kode produk belum ditemukan di daftar Kode Produk'))
  assert.equal(derived.products.find(product => product.ean13 === '8991002050020')?.code, 'PX')
})

test('produsen dengan kode bukan 4 huruf', () => {
  assert.ok(deriveMaster(sources, [{ ...producers[0]!, code: 'UJI' }]).orders[0]?.issues.includes('Kode produsen harus 4 huruf'))
})

test('tanggal terbit kosong, deadline lebih awal, nomor tak terbaca, dan lebih dari 999 kardus', () => {
  const issues = deriveMaster({ ...sources, orders: [order('Nomor 2', 'Probiomax', '500 ml', { issued: '', deadline: '2026-11-01', qty: 15 * 1000 })] }, producers).orders[0]?.issues
  assert.deepEqual(issues, ['Tanggal terbit kosong', 'Nomor PO tidak bisa dibaca', 'Lebih dari 999 kardus'])
  assert.deepEqual(deriveMaster({ ...sources, orders: [order('PO.009/CNTG/FLEXO/2026', 'Probiomax', '500 ml', { deadline: '2026-11-01' })] }, producers).orders[0]?.issues, [
    'Deadline lebih awal dari tanggal terbit',
  ])
})

test('EAN di kolom SKU mengalahkan pencocokan nama', () => {
  const found = deriveMaster({ ...sources, orders: [order('PO.010/CNTG/FLEXO/2026', 'Nama Lain', '500 ml', { sku: '8991002050020' })] }, producers).orders[0]
  assert.equal(found?.code, 'PX')
})

test('dua baris 03B cocok untuk satu produk: pesan membedakan baris, produk tanpa kardus', () => {
  const twoRows: ActiveSources = {
    ...sources,
    cartons: [
      ...sources.cartons,
      { package: 'Botol Agro', size: '500 ml', perBox: 24, box: 'Kardus XL', status: 'Done', users: ['ProbioMax'], layout: '', layer: '', partition: '' },
    ],
  }
  const result = deriveMaster(twoRows, producers)
  assert.ok(result.warnings.includes('PX 500 ml cocok dengan dua baris 03B: Botol Agro isi 15 per Kardus L dan Botol Agro isi 24 per Kardus XL.'))
  assert.equal(result.products.find(product => product.ean13 === '8991002050020')?.carton, null)
})

test('PO buatan aplikasi dicocokkan lewat EAN yang dipilih walau namanya berbeda', () => {
  const result = deriveMaster({ ...sources, orders: [order('PO.009/CNTG/FLEXO/2026', 'Probiomax Botol', '500ml', { origin: 'aplikasi', ean13: '8991002050020' })] }, producers)
  assert.deepEqual([result.orders[0]?.ean13, result.orders[0]?.code, result.orders[0]?.issues], ['8991002050020', 'PX', []])
})

test('tipe kardus L atau XL di Master PO dibandingkan dengan 03B', () => {
  const orders = [
    order('PO.002/CNTG/FLEXO/2026', 'Probiomax', '500 ml', { fileBox: { perBox: 15, box: 'XL (40 x 30 x 25 cm)' } }),
    order('PO.003/CNTG/FLEXO/2026', 'Probiomax', '500 ml', { fileBox: { perBox: 15, box: 'L (36 x 21.5 x 20 cm)' } }),
    order('PO.004/CNTG/FLEXO/2026', 'Probiomax', '500 ml', { fileBox: { perBox: 15, box: 'Perlu konfirmasi' } }),
  ]
  assert.deepEqual(deriveMaster({ ...sources, orders }, producers).boxMismatches, ['PO.002/CNTG/FLEXO/2026: Master PO menulis kardus XL, 03B kardus L'])
})

test('berat kardus 03B ikut ke PO; baris 03B lama tanpa berat menjadi kosong', () => {
  const [agro, ...rest] = sources.cartons
  const weighed = deriveMaster({ ...sources, cartons: [{ ...agro!, weightGrams: 12550 }, ...rest] }, producers)
  assert.equal(weighed.orders.find(item => item.product === 'Probiomax')?.cartonWeightGrams, 12550)
  assert.equal(derived.orders.find(item => item.product === 'Probiomax')?.cartonWeightGrams, null)
})

test('EAN yang tercatat dua kali di master: PO memakai baris pertama, sama untuk SKU dan EAN pilihan', () => {
  const twice: ActiveSources = {
    ...sources,
    products: [...sources.products, { ean13: '8991002050020', name: 'Probiomax Lama', size: '1000 ml', code: 'MO', producerName: 'Cantiga' }],
    orders: [order('PO.011/CNTG/FLEXO/2026', 'Nama Lain', '500 ml', { sku: '8991002050020' }), order('PO.012/CNTG/FLEXO/2026', 'Nama Lain', '500 ml', { origin: 'aplikasi', ean13: '8991002050020' })],
  }
  assert.deepEqual(
    deriveMaster(twice, producers).orders.map(item => item.code),
    ['PX', 'PX'],
  )
})

test('pencocokan nama hanya memakai produk dengan ukuran yang sama, dalam urutan master', () => {
  const sized: ActiveSources = {
    ...sources,
    products: [...sources.products, { ean13: '8991002051003', name: 'Probiomax', size: '1000 ml', code: 'MO', producerName: 'Cantiga' }],
    orders: [order('PO.013/CNTG/FLEXO/2026', 'Probiomax', '1000 ml'), order('PO.014/CNTG/FLEXO/2026', 'Probiomax', '500 ml')],
  }
  assert.deepEqual(
    deriveMaster(sized, producers).orders.map(item => item.ean13),
    ['8991002051003', '8991002050020'],
  )
})
