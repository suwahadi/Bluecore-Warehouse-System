import { test } from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, unzipSync } from 'fflate'
import { cellDate } from '@/domain/sources/cells'
import { sheetNames, xlsxFile } from '@/domain/sources/xlsx-file'
import { EXPORT_HEADERS, EXPORT_WIDTHS, exportFileName, exportRow, type ExportPo } from '@/domain/po/master-export'
import { readWorkbook } from '@/server/sources/workbook'

const PO: ExportPo = {
  status: 'Proses packing',
  producer: 'Cantiga',
  order: { no: 7, number: 'PO.007/CNTG/FLEXO/2026', planned: '', issued: '2026-11-17', deadline: '2026-11-20', product: 'Probiomax', variant: '500 ml', sku: 'SKU-7', qty: 375, ean13: null },
  code: 'PX',
  ean13: '8992005050023',
  perBox: 15,
  box: 'L',
  total: 25,
  batchPrinted: true,
  cartons: [
    { printed: true, status: 'terkirim', onShipment: true },
    { printed: true, status: 'selesai', onShipment: true },
    { printed: true, status: 'selesai', onShipment: false },
    { printed: true, status: 'packing', onShipment: false },
  ],
  origin: 'aplikasi',
}

test('nama file dan 23 kolom sesuai prototipe, tanpa kolom harga', () => {
  assert.equal(exportFileName(new Date('2026-12-28T07:05:00Z')), 'Master PO - 2026-12-28 14.05.xlsx')
  assert.equal(exportFileName(new Date('2026-12-27T17:00:00Z')), 'Master PO - 2026-12-28 00.00.xlsx')
  assert.deepEqual([EXPORT_HEADERS.length, EXPORT_WIDTHS.length], [23, 23])
  assert.equal(EXPORT_HEADERS.some(header => /harga|hpp|total purchase/i.test(header)), false)
})

test('satu baris PO: angka kemajuan, tanggal sebagai tanggal, kolom kosong tetap kosong', () => {
  assert.deepEqual(exportRow(PO), [
    'Proses packing', 7, 'PO.007/CNTG/FLEXO/2026', 'Cantiga', null, { date: '2026-11-17' }, { date: '2026-11-20' }, 'Probiomax', '500 ml', 'SKU-7', null, 'PX', '8992005050023', 375, 15, 'L', 25,
    'ya', '4/25', '3/25', '2/25', '1/25', 'Buat PO',
  ])
  assert.deepEqual(exportRow({ ...PO, origin: 'file', batchPrinted: false, cartons: [], perBox: null, box: null, total: 0, code: null, ean13: null }).slice(11), [null, null, 375, null, null, 0, 'tidak', '0/0', '0/0', '0/0', '0/0', 'Master PO'])
})

test('file Excel terbaca lagi dengan isi yang sama, termasuk tanda khusus dan awalan rumus', () => {
  const rows = [['Nama', 'Terbit', 'Qty'], ['=1+1 & "<b>"', { date: '2027-01-05' }, 12], [null, null, null], ['  spasi', null, 0]]
  const bytes = xlsxFile([{ name: 'Cantiga', widths: [10, 12, 8], rows }, { name: 'Kosong', widths: [], rows: [] }])
  const { sheets } = readWorkbook('uji.xlsx', bytes)
  assert.deepEqual(sheets.map(sheet => sheet.name), ['Cantiga', 'Kosong'])
  const [sheet] = sheets
  assert.deepEqual([sheet?.rows[1]?.[0], cellDate(sheet?.rows[1]?.[1] ?? null), sheet?.rows[1]?.[2], sheet?.rows[3]], ['=1+1 & "<b>"', '2027-01-05', 12, ['  spasi', null, 0]])
  const files = unzipSync(bytes)
  assert.match(strFromU8(files['xl/styles.xml']!), /dd\/mm\/yyyy/)
  assert.match(strFromU8(files['xl/worksheets/sheet1.xml']!), /state="frozen"/)
  assert.equal(strFromU8(files['xl/worksheets/sheet1.xml']!).includes('<f>'), false)
})

test('nama lembar dibersihkan, paling panjang 31 huruf, dan tidak pernah sama', () => {
  const long = 'Produsen Dengan Nama Sangat Panjang Sekali'
  assert.deepEqual(sheetNames(['A/B:C*?[]\\', "'Kutip'", '', long, long, 'cantiga', 'Cantiga']), ['A B C', 'Kutip', 'Lembar', long.slice(0, 31).trim(), `${long.slice(0, 29).trim()} 2`, 'cantiga', 'Cantiga 2'])
})
