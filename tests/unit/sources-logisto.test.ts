import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deriveMaster, type ActiveSources, type DeriveProducer } from '@/domain/sources/derive'
import { LOGISTO_CARTONS, logistoCarton, vendorProducts } from '@/domain/sources/logisto'
import type { StoredOrder } from '@/domain/sources/types'
import { EARLIER_PRODUCTS, KIHK_PRODUCTS, LOGISTO_03B, LOGISTO_CODES, LOGISTO_PRODUCTS } from '../support/logisto'

const producers: DeriveProducer[] = [
  { id: 'cantiga', code: 'CNTG', name: 'Cantiga', manufacturerNo: 2 },
  { id: 'sjb', code: 'SJBT', name: 'SJB (Sri Jaya)', manufacturerNo: 1 },
  { id: 'tanpa', code: 'TNPA', name: 'Tanpa Nomor', manufacturerNo: null },
  { id: 'logisto', code: 'LGST', name: 'Logisto', manufacturerNo: 8 },
]

const order = (producerId: string, product: string, variant: string, overrides: Partial<StoredOrder> = {}): StoredOrder => ({
  producerId,
  no: 1,
  number: `PO.0001/${producers.find(item => item.id === producerId)?.code}/FLEXO/2027`,
  planned: '',
  issued: '2027-01-04',
  deadline: '2027-01-11',
  product,
  variant,
  sku: '',
  qty: 540,
  fileBox: { perBox: null, box: '' },
  origin: 'file',
  ...overrides,
})

const sources = (orders: StoredOrder[], cartons: ActiveSources['cartons'] = LOGISTO_03B): ActiveSources => ({
  codes: LOGISTO_CODES,
  manufacturers: [{ m: 8, name: 'Logisto' }],
  products: [...EARLIER_PRODUCTS, ...KIHK_PRODUCTS, ...LOGISTO_PRODUCTS],
  cartons,
  orders,
})

const derivedOne = (item: StoredOrder, cartons?: ActiveSources['cartons']) => {
  const [found] = deriveMaster(sources([item], cartons), producers).orders
  return [found?.ean13, found?.code, found?.perBox, found?.box, found?.issues]
}

test('FishBond 10 gr: Logisto memakai barcode dan isi Logisto, vendor lain tetap barcode lama isi 270', () => {
  assert.deepEqual(derivedOne(order('logisto', 'FishBond', '10 gr')), ['8998018001039', 'FB', 117, 'Kardus Logisto', []])
  for (const vendor of ['cantiga', 'sjb', 'tanpa']) assert.deepEqual(derivedOne(order(vendor, 'FishBond', '10 gr')).slice(0, 4), ['8991018001030', 'FB', 270, 'Kardus L'], vendor)
})

test('GreenMed 25 ml dengan SKU GM.25ML benar untuk Logisto dan Cantiga', () => {
  for (const sku of ['GM.25ML', 'gm-25', 'GM_25ML', 'GM/25', 'GM 25ML', 'GM']) {
    assert.deepEqual(derivedOne(order('logisto', 'Green Med Botol', '25 ml', { sku })).slice(0, 4), ['8998054002533', 'GM', 117, 'Kardus Logisto'], sku)
    assert.deepEqual(derivedOne(order('cantiga', 'Green Med Botol', '25 ml', { sku })).slice(0, 4), ['8992054002531', 'GM', 270, 'Kardus L'], sku)
  }
})

test('ukuran yang tidak ada di daftar Logisto memakai 03B', () => {
  assert.deepEqual(derivedOne(order('logisto', 'GreenMed', '100 ml')).slice(0, 4), ['8998054010033', 'GM', 168, 'Kardus XL'])
  assert.deepEqual(derivedOne(order('logisto', 'Aquaseptic', '100 ml')).slice(0, 4), ['8998060010034', 'AQS', 168, 'Kardus XL'])
  assert.deepEqual(derivedOne(order('logisto', 'Aquaseptic', '250 ml')).slice(0, 4), ['8998060025038', 'AQS', 28, 'Kardus L'])
})

test('barcode yang tertulis di PO dipakai apa adanya, isi kardus tetap menurut vendor PO', () => {
  assert.deepEqual(derivedOne(order('logisto', 'FishBond', '10 gr', { sku: '8991018001030' })).slice(0, 4), ['8991018001030', 'FB', 117, 'Kardus Logisto'])
  assert.deepEqual(derivedOne(order('logisto', 'FishBond', '10 gr', { ean13: '8991018001030' })).slice(0, 4), ['8991018001030', 'FB', 117, 'Kardus Logisto'])
  assert.deepEqual(derivedOne(order('cantiga', 'FishBond', '10 gr', { ean13: '8998018001039' })).slice(0, 4), ['8998018001039', 'FB', 270, 'Kardus L'])
})

test('Logisto memakai barcode lama bila belum punya barcode sendiri untuk ukuran itu', () => {
  assert.deepEqual(derivedOne(order('logisto', 'Popcorn Caramel', '25 ml')).slice(0, 4), ['8992043002559', 'EEPC', 117, 'Kardus Logisto'])
})

test('Essen 25 ml yang sudah punya barcode Logisto: nama panjang, nama di daftar Kode Produk, dan SKU menuju barcode Logisto', () => {
  const melon = ['8998039002558', 'EEMC', 117, 'Kardus Logisto', []]
  assert.deepEqual(derivedOne(order('logisto', 'Essen Melon Cream', '25 ml')), melon)
  assert.deepEqual(derivedOne(order('logisto', 'Melon Cream', '25 ml')), melon)
  assert.deepEqual(derivedOne(order('logisto', 'Essen Melon Cream', '25 ml', { sku: 'EEMC.25ML' })), melon)
  assert.deepEqual(derivedOne(order('logisto', 'Tokyo Banana', '25 ml')), ['8998042002552', 'EETB', 117, 'Kardus Logisto', []])
  assert.deepEqual(derivedOne(order('logisto', 'Mangga Affrica', '25 ml')), ['8998040002554', 'EEMA', 117, 'Kardus Logisto', []])
  assert.deepEqual(derivedOne(order('cantiga', 'Melon Cream', '25 ml')).slice(0, 2), ['8992039002556', 'EEMC'])
  assert.deepEqual(derivedOne(order('cantiga', 'Tokyo Banana', '25 ml')), [null, null, null, null, ['Produk belum cocok dengan master']])
})

test('vendor lain tidak pernah mendapat barcode Logisto walau hanya itu yang ada', () => {
  assert.deepEqual(derivedOne(order('cantiga', 'Essen Lavender', '15 ml')), [null, null, null, null, ['Produk belum cocok dengan master']])
  assert.deepEqual(derivedOne(order('logisto', 'Essen Lavender', '15 ml')), ['8998052001552', 'EELV', 135, 'Kardus Logisto', []])
})

test('39 produk Logisto punya isi per kardus: Essen 15 ml 135, 25 ml 117, dan 30 ml 70', () => {
  const orders = LOGISTO_PRODUCTS.map((product, index) => order('logisto', product.name, product.size, { number: `PO.${index + 1}/LGST/FLEXO/2027` }))
  const derived = deriveMaster(sources(orders), producers).orders
  assert.equal(LOGISTO_PRODUCTS.length, 39)
  assert.deepEqual(derived.map(item => item.ean13), LOGISTO_PRODUCTS.map(product => product.ean13))
  assert.deepEqual(derived.flatMap(item => item.issues), [])
  assert.deepEqual([...new Set(derived.filter(item => item.variant === '15 ml').map(item => item.perBox))], [135])
  assert.deepEqual([...new Set(derived.filter(item => item.variant === '25 ml').map(item => item.perBox))], [117])
  assert.deepEqual([...new Set(derived.filter(item => item.variant === '30 ml').map(item => item.perBox))], [70])
})

test('Kohiro Ikan Hias Kecil terpisah dari Kohiro: isi 90, 24, 15, 15', () => {
  const found = KIHK_PRODUCTS.map(product => derivedOne(order('cantiga', product.name, product.size)).slice(0, 4))
  assert.deepEqual(found, [
    ['8992064010021', 'KIHK', 90, 'Kardus XL'],
    ['8992064025025', 'KIHK', 24, 'Kardus L'],
    ['8992064050027', 'KIHK', 15, 'Kardus L'],
    ['8992064100029', 'KIHK', 15, 'Kardus XL'],
  ])
  assert.deepEqual(derivedOne(order('cantiga', 'Kohiro', '100 ml', { sku: '003.KH.100' })).slice(0, 2), ['8991003010023', 'KH'])
})

test('isi kardus Logisto tidak bergantung pada isi 03B', () => {
  assert.deepEqual(derivedOne(order('logisto', 'FishBond', '10 gr'), []).slice(0, 4), ['8998018001039', 'FB', 117, 'Kardus Logisto'])
})

test('perbedaan dengan Master PO menyebut standar Logisto, bukan 03B', () => {
  const written = (perBox: number, box: string) => deriveMaster(sources([order('logisto', 'FishBond', '10 gr', { fileBox: { perBox, box } })]), producers).boxMismatches
  assert.deepEqual(written(270, 'L (36 × 21,5 × 20)'), [
    'PO.0001/LGST/FLEXO/2027: Master PO menulis 270 per kardus, standar Logisto 117',
    'PO.0001/LGST/FLEXO/2027: Master PO menulis kardus L, standar Logisto kardus Logisto',
  ])
  assert.deepEqual(written(117, 'Logisto'), [])
  assert.deepEqual(written(117, 'Kardus Logisto'), [])
})

test('daftar isi kardus Logisto memakai kode dari Master EAN-13', () => {
  assert.deepEqual(
    LOGISTO_CARTONS.map(carton => [carton.package, carton.size, carton.perBox, carton.box, carton.layout, carton.codes.join(' ')]),
    [
      ['Botol Fliptop', '25 ml', 117, 'Kardus Logisto', '9 baris × 13 botol, 1 tingkat', 'FB GM AQS EEMC EEMA EETB EEPC EESC EEIC EEBL EELV EEADB EEATCP EEDMH'],
      ['Botol Tetes', '15 ml', 135, 'Kardus Logisto', '10 baris zigzag (14 dan 13), 1 tingkat', 'EEMC EEMA EETB EEPC EESC EEIC EEBL EELV EEADB EEATCP EEDMH EEJM EEJA EEKC EEIS SSS SSKC SSJA SSB SSM'],
      ['Botol Tetes', '30 ml', 70, 'Kardus Logisto', '7 baris × 10 botol, 1 tingkat', 'EEMC EEMA EETB EEPC EESC EEIC EEBL EELV EEADB EEATCP EEDMH EEJM EEJA EEKC EEIS SSS SSKC SSJA'],
    ],
  )
  assert.equal(logistoCarton(8, { code: 'FB', size: '10 g' })?.perBox, 117)
  assert.equal(logistoCarton(2, { code: 'FB', size: '10 gr' }), null)
  assert.equal(logistoCarton(null, { code: 'FB', size: '10 gr' }), null)
  assert.equal(logistoCarton(8, { code: null, size: '10 gr' }), null)
})

test('daftar produk per vendor: tidak ada produk ganda', () => {
  const catalog = [...EARLIER_PRODUCTS, ...KIHK_PRODUCTS, ...LOGISTO_PRODUCTS]
  const logisto = vendorProducts(catalog, 8)
  assert.deepEqual(logisto.filter(product => product.ean13.startsWith('8998')), LOGISTO_PRODUCTS)
  assert.deepEqual(logisto.filter(product => !product.ean13.startsWith('8998')).map(product => product.ean13), ['8992043002559', '8991003010023', ...KIHK_PRODUCTS.map(product => product.ean13)])
  for (const manufacturerNo of [1, 2, null]) assert.deepEqual(vendorProducts(catalog, manufacturerNo), [...EARLIER_PRODUCTS, ...KIHK_PRODUCTS])
})

test('barcode tertulis yang tidak ada di master tidak berpindah ke barcode vendor lain', () => {
  const missing = [null, null, null, null, ['Produk belum cocok dengan master']]
  const withoutLogisto = (item: StoredOrder) => {
    const [found] = deriveMaster({ ...sources([item]), products: EARLIER_PRODUCTS }, producers).orders
    return [found?.ean13, found?.code, found?.perBox, found?.box, found?.issues]
  }
  assert.deepEqual(withoutLogisto(order('logisto', 'FishBond', '10 gr', { ean13: '8998018001039' })), missing)
  assert.deepEqual(derivedOne(order('logisto', 'Popcorn Caramel', '25 ml', { sku: '8998043002551' })), missing)
  const oldBarcode = deriveMaster({ ...sources([order('logisto', 'FishBond', '10 gr', { ean13: '8991018001030' })]), products: LOGISTO_PRODUCTS }, producers).orders[0]
  assert.deepEqual([oldBarcode?.ean13, oldBarcode?.issues], [null, ['Produk belum cocok dengan master']])
})

test('barcode lama yang dibetulkan di master tetap mengikuti nama produk untuk vendor selain Logisto', () => {
  assert.equal(derivedOne(order('cantiga', 'FishBond', '10 gr', { ean13: '8991018009999' }))[0], '8991018001030')
})

test('baris 03B yang menulis 10 gr sendiri menang atas aturan kemasan Fliptop 25 ml', () => {
  const [fliptop] = LOGISTO_03B.filter(row => row.size.startsWith('25 ml'))
  assert.ok(fliptop)
  const own = { ...fliptop, size: '10 gr', perBox: 250, users: ['Fishbond'] }
  assert.equal(derivedOne(order('cantiga', 'FishBond', '10 gr'), [...LOGISTO_03B, own])[2], 250)
  assert.equal(derivedOne(order('cantiga', 'FishBond', '10 gr'), [own])[2], 250)
  assert.equal(derivedOne(order('logisto', 'FishBond', '10 gr'), [...LOGISTO_03B, own])[2], 117)
})
