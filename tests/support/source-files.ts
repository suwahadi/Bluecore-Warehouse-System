import { buildXlsx, type FixtureCell } from './xlsx'

export const PRICE = 987654321

export type SourceFile = { name: string; bytes: Uint8Array }

const PO_HEADER: FixtureCell[] = [
  'No',
  'No. Purchase Order',
  'rencana Penerbitan PO',
  'Tanggal Actual Penerbitan PO',
  'Tanggal Inbound/ Deadline Pengiriman',
  'Produk',
  'Varian Produk',
  'Kode SKU',
  'HPP (Rp)',
  'Qty Purchase Order',
  'Total Purchase Order',
  'Isi Per Karton',
  'Total Karton',
  'Ukuran Kardus',
]

export type FixtureOrder = { no: number; number: string; deadline: number; product: string; variant: string; qty: number; sku?: string; issued?: number }

export const CANTIGA_ORDERS: FixtureOrder[] = [
  { no: 1, number: 'PO.001/CNTG/FLEXO/2026', deadline: 46346, product: 'Probiomax', variant: '500 ml', qty: 375 },
  { no: 2, number: 'PO.002/CNTG/FLEXO/2026', deadline: 46346, product: 'Maxicure', variant: '500 ml', qty: 75 },
]

const poRow = (order: FixtureOrder): FixtureCell[] => [order.no, order.number, null, order.issued ?? 46343, order.deadline, order.product, order.variant, order.sku ?? null, PRICE, order.qty, PRICE, 15, 25, 'L (36 x 21.5 x 20 cm)']

export const masterPoFile = (orders: FixtureOrder[] = CANTIGA_ORDERS, name = 'MASTER PO.xlsm', otherTabs: Record<string, FixtureOrder[]> = {}): SourceFile => ({
  name,
  bytes: buildXlsx({
    Ringkasan: [['Forecast Pembelian Bluecore November 2026']],
    'PO Cantiga': [
      ['PO Cantiga'],
      [],
      [],
      PO_HEADER,
      ...orders.map(poRow),
      [null, null, null, null, null, 'Total Sisa', null, null, null, 450, PRICE, null, null, null],
    ],
    ...Object.fromEntries(Object.entries(otherTabs).map(([tab, tabOrders]) => [tab, [[tab], [], [], PO_HEADER, ...tabOrders.map(poRow)]])),
  }),
})

export const MAXICURE_EAN_ROW: FixtureCell[] = [null, 3, 'Bluecore', 'Cantiga', 'Supplemen', 'Maxicure', '500 ml', 899, '899-2-006-0500-2']

export const eanFile = (extra: FixtureCell[][] = []): SourceFile => ({
  name: 'Master EAN-13.xlsx',
  bytes: buildXlsx({
    'ALL BARCODE': [
      [null, 'No', 'Brand', 'Manufacture', 'Category', 'Nama Product', 'Size', 'Kode (Negara)', 'KODE BARCODE'],
      [null, 1, 'Bluecore', 'Cantiga', 'Supplemen', 'Probiomax', '500 ml', 899, '899-2-005-0500-2'],
      [null, 2, 'Bluecore', 'Sri Jaya', 'Supplemen', 'Max Oil ', '100 ml', 899, '899-1-001-0100-1'],
      ...extra,
    ],
  }),
})

export const kodeFile = (extra: Array<[string, string]> = [], name = 'Kode.xlsm'): SourceFile => ({
  name,
  bytes: buildXlsx({
    'Kode Produk': [['Kode PPP', 'Nama produk'], ['MO', 'Max Oil'], ['PX', 'Probiomax'], ['MXC', 'MaxiCure'], ...extra],
    'Kode Manufacturer': [['Kode M', 'Manufacturer'], [1, 'Imam/Sri Jaya'], [2, 'Agroboost/Cantiga']],
  }),
})

export const kartonFile = (options: { gross?: [FixtureCell, FixtureCell] | null; extraUser?: string } = {}): SourceFile => {
  const gross = options.gross === undefined ? [12.55, 11.2] : options.gross
  const users = `MaxOil, ProbioMax, MaxiCure${options.extraUser ? `, ${options.extraUser}` : ''}`
  const weight = (index: 0 | 1): FixtureCell[] => (gross ? [gross[index]] : [])
  return {
    name: '03B.xlsx',
    bytes: buildXlsx({
      '03B_Standar_Karton': [
        [null, '03B · STANDAR KARTON / KARDUS'],
        [],
        [null, 'No', 'Jenis kemasan / botol', 'Ukuran produk / size', 'Produk yang memakai', 'Isi per dus (pcs)', 'Tipe kardus', 'Status', ...(gross ? ['Gross (kg)'] : [])],
        [null, 1, 'Botol Agro', '500 ml', users, { raw: '15.0' }, 'Kardus L', 'Done', ...weight(0)],
        [null, 2, 'Botol Agro', '100 ml', 'MaxOil, ProbioMax', 90, 'Kardus XL', 'Done', ...weight(1)],
      ],
    }),
  }
}
