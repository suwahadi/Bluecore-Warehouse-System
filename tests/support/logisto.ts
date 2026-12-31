import { ean13From } from '@/domain/sources/cells'
import type { SourceProduct } from '@/domain/sources/ean'
import type { CartonRow } from '@/domain/sources/karton'
import type { ProductCode } from '@/domain/sources/kode'
import type { SourceFile } from './source-files'
import { buildXlsx, type FixtureCell } from './xlsx'

const ESSEN: Array<[code: string, name: string, ean15: string, ean30: string]> = [
  ['EEMC', 'Essen Melon Cream', '8998039001551', '8998039003050'],
  ['EEMA', 'Essen Mangga Affrica', '8998040001557', '8998040003056'],
  ['EEJM', 'Jeruk Mandarin', '8998041001556', '8998041003055'],
  ['EETB', 'Essen Tokyo Banana', '8998042001555', '8998042003054'],
  ['EEPC', 'Essen Popcorn Caramel', '8998043001554', '8998043003053'],
  ['EESC', 'Essen Salted Caramel', '8998049001558', '8998049003057'],
  ['EEIC', 'Essen Irish Cream', '8998050001554', '8998050003053'],
  ['EEBL', 'Essen Blue Lagoon', '8998051001553', '8998051003052'],
  ['EELV', 'Essen Lavender', '8998052001552', '8998052003051'],
  ['EEADB', 'Essen Amis Durian Bawang', '8998061001550', '8998061003059'],
  ['EEATCP', 'Essen Anggur Tinta Cumi Predator', '8998062001559', '8998062003058'],
  ['EEDMH', 'Essen Durian Minyak Hiu', '8998063001558', '8998063003057'],
  ['EEJA', 'Essen Jeroan Ayam', '8998033001557', '8998033003056'],
  ['EEKC', 'Essen King Crab', '8998034001556', '8998034003055'],
  ['EEIS', 'Essen Indukan Salmon', '8998022001551', '8998022003050'],
]

const CODE_LIST_NAMES: Record<string, string> = { EEMC: 'Melon Cream', EEMA: 'Mangga Affrica', EETB: 'Tokyo Banana', EEPC: 'Popcorn Caramel' }

const product = (ean13: string, code: string, name: string, size: string, producerName: string): SourceProduct => ({ ean13, code, name, size, producerName })

export const KIHK_PRODUCTS: SourceProduct[] = [
  product('8992064010021', 'KIHK', 'Kohiro Ikan Hias Kecil', '100 ml', 'Cantiga'),
  product('8992064025025', 'KIHK', 'Kohiro Ikan Hias Kecil', '250 ml', 'Cantiga'),
  product('8992064050027', 'KIHK', 'Kohiro Ikan Hias Kecil', '500 ml', 'Cantiga'),
  product('8992064100029', 'KIHK', 'Kohiro Ikan Hias Kecil', '1000 ml', 'Cantiga'),
]

export const LOGISTO_PRODUCTS: SourceProduct[] = [
  product('8998018001039', 'FB', 'FishBond', '10 gr', 'Logisto'),
  product('8998054002533', 'GM', 'GreenMed', '25 ml', 'Logisto'),
  product('8998054010033', 'GM', 'GreenMed', '100 ml', 'Logisto'),
  product('8998060002534', 'AQS', 'Aquaseptic', '25 ml', 'Logisto'),
  product('8998060010034', 'AQS', 'Aquaseptic', '100 ml', 'Logisto'),
  product('8998060025038', 'AQS', 'Aquaseptic', '250 ml', 'Logisto'),
  ...ESSEN.flatMap(([code, name, ean15, ean30]) => [product(ean15, code, name, '15 ml', 'Logisto'), product(ean30, code, name, '30 ml', 'Logisto')]),
  product('8998039002558', 'EEMC', 'Essen Melon Cream', '25 ml', 'Logisto'),
  product('8998042002552', 'EETB', 'Essen Tokyo Banana', '25 ml', 'Logisto'),
  product('8998040002554', 'EEMA', 'Essen Mangga Affrica', '25 ml', 'Logisto'),
]

export const EARLIER_PRODUCTS: SourceProduct[] = [
  product('8991018001030', 'FB', 'FishBond', '10 gr', 'Sri Jaya'),
  product('8992054002531', 'GM', 'GreenMed', '25 ml', 'Cantiga'),
  product('8992054010031', 'GM', 'GreenMed', '100 ml', 'Cantiga'),
  product('8991060002535', 'AQS', 'Aquaseptic', '25 ml', 'Sri Jaya'),
  product('8991060010035', 'AQS', 'Aquaseptic', '100 ml', 'Sri Jaya'),
  product('8991060025039', 'AQS', 'Aquaseptic', '250 ml', 'Sri Jaya'),
  product('8992039002556', 'EEMC', 'Melon Cream', '25 ml', 'Cantiga'),
  product('8992043002559', 'EEPC', 'Popcorn Caramel', '25 ml', 'Cantiga'),
  product('8991003010023', 'KH', 'Kohiro', '100 ml', 'Sri Jaya'),
]

export const LOGISTO_CODES: ProductCode[] = [
  { code: 'KH', name: 'Kohiro' },
  { code: 'KIHK', name: 'Kohiro Ikan Hias Kecil' },
  { code: 'FB', name: 'Fish Bond' },
  { code: 'GM', name: 'GreenMed' },
  { code: 'AQS', name: 'Aquaseptic' },
  ...ESSEN.map(([code, name]) => ({ code, name: CODE_LIST_NAMES[code] ?? name })),
]

const row = (pack: string, size: string, perBox: number, box: CartonRow['box'], users: string[]): CartonRow => ({ package: pack, size, perBox, box, status: 'Done', users, layout: '', layer: '', partition: '', weightGrams: null })

export const LOGISTO_03B: CartonRow[] = [
  row('Botol Agro', '100 ml', 90, 'Kardus XL', ['Kohiro', 'Kohiro Ikan Hias Kecil']),
  row('Botol Agro', '250 ml', 24, 'Kardus L', ['Kohiro', 'Kohiro Ikan Hias Kecil']),
  row('Botol Agro', '500 ml', 15, 'Kardus L', ['Kohiro', 'Kohiro Ikan Hias Kecil']),
  row('Botol Agro', '1 L (1000 ml)', 15, 'Kardus XL', ['Kohiro', 'Kohiro Ikan Hias Kecil']),
  row('Botol Fliptop', '100 ml', 168, 'Kardus XL', ['AquaSeptic', 'GreenMed']),
  row('Botol Fliptop', '25 ml ("Fliptop 30ml")', 270, 'Kardus L', ['Fishbond', 'AquaSeptic', 'GreenMed']),
  row('Botol Fliptop', '250 ml', 28, 'Kardus L', ['AquaSeptic']),
]

const EAN_HEADER: FixtureCell[] = ['No', 'Nama Product', 'Size', 'Kode PPP', 'Manufacture', 'KODE BARCODE']

const filler = (index: number): FixtureCell[] => [index, `Produk Lama ${index}`, '100 ml', 'MO', 'Cantiga', ean13From(`8992900${String(index).padStart(5, '0')}`)]

export const MASTER_SHEET_PRODUCTS = 162

export const masterSheetFile = (): SourceFile => {
  const known = [...EARLIER_PRODUCTS, ...KIHK_PRODUCTS, ...LOGISTO_PRODUCTS]
  const listed = known.map(({ ean13, code, name, size, producerName }, index): FixtureCell[] => [index + 1, name, size, code, producerName, ean13])
  return {
    name: 'Master EAN-13.xlsx',
    bytes: buildXlsx({
      'Arsip - ALL BARCODE': [EAN_HEADER, filler(999)],
      BARCODE: [EAN_HEADER, ...listed, ['', 'Magalarva', '', 'ML', 'Magalarva', '899-6-036-Cek'], ...Array.from({ length: MASTER_SHEET_PRODUCTS - known.length }, (_, index) => filler(index + 1))],
    }),
  }
}

export const logistoKodeFile = (): SourceFile => ({
  name: 'Kode.xlsx',
  bytes: buildXlsx({
    'Kode Produk': [['Kode PPP', 'Nama produk'], ['MO', 'Max Oil'], ...LOGISTO_CODES.map(({ code, name }) => [code, name])],
    'Kode Manufacturer': [['Kode M', 'Manufacturer'], [1, 'Imam/Sri Jaya'], [2, 'Agroboost/Cantiga'], [8, 'Logisto']],
  }),
})

export const logisto03bFile = (perBox: { fliptop: number } = { fliptop: 270 }): SourceFile => ({
  name: '03B.xlsx',
  bytes: buildXlsx({
    '03B_Standar_Karton': [
      ['Jenis kemasan / botol', 'Ukuran produk / size', 'Produk yang memakai', 'Isi per dus (pcs)', 'Tipe kardus', 'Status', 'Gross (kg)'],
      ...LOGISTO_03B.map((carton): FixtureCell[] => [carton.package, carton.size, carton.users.join(', '), carton.perBox === 270 ? perBox.fliptop : carton.perBox, carton.box, carton.status, 12.5]),
    ],
  }),
})
