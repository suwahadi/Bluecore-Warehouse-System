import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMasterPo, producerForTab } from '@/domain/sources/master-po'
import type { ProducerRef } from '@/domain/sources/types'
import { readWorkbook } from '@/server/sources/workbook'
import { buildXlsx, type FixtureCell } from '../support/xlsx'

const PRICE = 987654321

const producers: ProducerRef[] = [
  { id: 'cantiga', code: 'CNTG', name: 'Cantiga' },
  { id: 'sjb', code: 'SJBT', name: 'SJB (Sri Jaya)' },
  { id: 'tbbs', code: 'TBBS', name: 'PT. Tiga Berkah Bersaudara' },
  { id: 'mgar', code: 'MGAR', name: 'Maggot (Ari)' },
]

const HEADER: FixtureCell[] = [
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

const tab = (title: string, rows: FixtureCell[][]): FixtureCell[][] => [[title], [], [], HEADER, ...rows]

const order = (no: number | null, number: string | null, issued: FixtureCell, deadline: FixtureCell, product: string, variant: string, qty: FixtureCell, perBox: FixtureCell = null, box: FixtureCell = null): FixtureCell[] => [
  no,
  number,
  null,
  issued,
  deadline,
  product,
  variant,
  null,
  PRICE,
  qty,
  PRICE,
  perBox,
  null,
  box,
]

const fixture = buildXlsx({
  Ringkasan: [['Forecast Pembelian Bluecore November 2026']],
  'PO Cantiga': tab('PO Cantiga', [
    order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', 450, 90, 'XL (46 x 26 x 28 cm)'),
    [null, null, null, null, null, 'Total Sisa', null, null, null, 47634, PRICE, 4263, 1936, null],
  ]),
  'PO SJB': tab('PO SJB', [[null, null, null, null, null, 'TOTAL', null, null, null, 0, null, null, null, null]]),
  'PO Tiga Berkah': tab('PO Tiga Berkah', [order(1, 'PO.001', 46337, '20-11-2026', 'Pelet Ikan Hias', '55 gr', 681, 132, 'Perlu konfirmasi')]),
  'PO Maggot Oil': tab('PO Maggot Oil', [order(1, 'PO.001', '16-11-2026', '18-11-2026', 'Maggot Oil', '15 L', 33), order(2, 'PO.002', '20-11-2026', 46124, 'Maggot Oil', '15 L', 33)]),
})

const parse = (bytes: Uint8Array) => parseMasterPo(readWorkbook('MASTER PO.xlsm', bytes), producers)

test('Master PO susunan asli: dua PO terbaca, bahan baku dan baris total dilewati dengan jejak', () => {
  const result = parse(fixture)
  assert.deepEqual(result.problems, [])
  assert.deepEqual(
    result.content.orders.map(item => [item.producerId, item.number, item.issued, item.deadline, item.qty]),
    [
      ['cantiga', 'PO.001/CNTG/FLEXO/2026', '2026-11-17', '2026-11-20', 450],
      ['tbbs', 'PO.001', '2026-11-11', '2026-11-20', 681],
    ],
  )
  assert.deepEqual(result.content.orders[0]?.fileBox, { perBox: 90, box: 'XL (46 x 26 x 28 cm)' })
  assert.equal(result.content.orders[0]?.no, 1)
  assert.equal(result.warnings[0], 'Kolom harga tidak dibaca dan tidak disimpan.')
  assert.ok(result.warnings.includes('PO Cantiga baris 6 dilewati: tanpa nomor PO (baris total).'))
  assert.ok(result.warnings.includes('Tab PO SJB belum berisi PO.'))
  assert.ok(result.warnings.includes('2 PO bahan baku tidak dimasukkan.'))
})

test('nilai kolom harga tidak pernah ikut hasil baca', () => {
  assert.doesNotMatch(JSON.stringify(parse(fixture)), new RegExp(String(PRICE)))
})

test('kode produsen di nomor PO harus sama dengan tab', () => {
  const result = parse(buildXlsx({ 'PO Cantiga': tab('PO Cantiga', [order(2, 'PO.002/SJBT/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', 10)]) }))
  assert.ok(result.problems.includes('PO Cantiga baris 5: kode produsen di PO.002/SJBT/FLEXO/2026 tidak sama dengan nama tab.'))
})

test('nomor ganda, qty bukan bilangan bulat, tanggal rusak, dan tab tanpa produsen', () => {
  const result = parse(
    buildXlsx({
      'PO Cantiga': tab('PO Cantiga', [
        order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', 450),
        order(2, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '500 ml', 375),
        order(3, 'PO.003/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '1000 ml', 'abc'),
        order(4, 'PO.004/CNTG/FLEXO/2026', 46343, 'besok', 'Maxicure', '250 ml', 360),
      ]),
      'PO Lain': tab('PO Lain', [order(1, 'PO.009', 46343, 46346, 'Probiomax', '100 ml', 10)]),
    }),
  )
  assert.ok(result.problems.includes('PO Cantiga baris 6: nomor PO.001/CNTG/FLEXO/2026 ganda untuk produsen yang sama.'))
  assert.ok(result.problems.includes('PO Cantiga baris 7: qty harus bilangan bulat.'))
  assert.ok(result.warnings.includes('PO Cantiga baris 8: tanggal deadline tidak terbaca dan tidak dipakai.'))
  assert.ok(result.problems.includes('PO Lain baris 5: produsen tidak dikenal.'))
})

test('nomor PO kosong padahal kolom No terisi', () => {
  const result = parse(buildXlsx({ 'PO Cantiga': tab('PO Cantiga', [order(7, null, 46343, 46346, 'Probiomax', '100 ml', 10)]) }))
  assert.ok(result.problems.includes('PO Cantiga baris 5: nomor PO kosong.'))
})

test('file tanpa tab PO', () => {
  assert.deepEqual(parse(buildXlsx({ Ringkasan: [['Forecast']] })).problems, ['Tidak ada tab PO. Butuh kolom No. Purchase Order, Produk, dan Qty.'])
})

test('tab PO ada tetapi tidak ada baris yang terbaca', () => {
  assert.ok(parse(buildXlsx({ 'PO SJB': tab('PO SJB', []) })).problems.includes('Tidak ada baris PO yang terbaca.'))
})

test('produsen dari nama tab: kata minimal 3 huruf, tepat satu produsen', () => {
  assert.equal(producerForTab('PO Maggot Oil', producers)?.id, 'mgar')
  assert.equal(producerForTab('PO Tiga Berkah', producers)?.id, 'tbbs')
  assert.equal(producerForTab('PO SJB', producers)?.id, 'sjb')
  assert.equal(producerForTab('PO Lain', producers), null)
  const withLogisto: ProducerRef[] = [...producers, { id: 'logisto', code: 'LGST', name: 'Logisto' }]
  for (const tab of ['PO Logisto', 'PO. LOGISTO 2027', 'Logisto', 'PO LGST']) assert.equal(producerForTab(tab, withLogisto)?.id, 'logisto', tab)
})

test('produsen dari nama tab: satu kata yang kebetulan sama di tengah nama produsen lain tidak cukup', () => {
  const others: ProducerRef[] = [{ id: 'uji3', code: 'UJI3', name: 'Produsen Uji Tiga' }, { id: 'cantiga', code: 'CNTG', name: 'Cantiga' }]
  assert.equal(producerForTab('PO Tiga Berkah', others), null)
  assert.equal(producerForTab('PO Cantiga', others)?.id, 'cantiga')
  assert.equal(producerForTab('PO UJI3', others)?.id, 'uji3')
})

test('baris PO bernomor tanpa qty atau tanpa produk menjadi masalah, bukan hilang diam-diam', () => {
  const result = parse(
    buildXlsx({
      'PO Cantiga': tab('PO Cantiga', [
        order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', null),
        order(2, 'PO.002/CNTG/FLEXO/2026', 46343, 46346, '', '100 ml', 40),
        order(3, null, null, null, '', '', null),
        [null, null, null, null, null, 'TOTAL', null, null, null, null, null, null, null, null],
        order(5, 'PO.005/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', 40),
      ]),
    }),
  )
  assert.deepEqual(result.problems, ['PO Cantiga baris 5: qty kosong.', 'PO Cantiga baris 6: produk kosong.'])
  assert.ok(result.warnings.includes('PO Cantiga baris 8 dilewati: tanpa nomor PO (baris total).'))
  assert.deepEqual(
    result.content.orders.map(item => item.number),
    ['PO.005/CNTG/FLEXO/2026'],
  )
})

test('nomor PO atau nama produk yang melebihi panjang kolom menjadi masalah', () => {
  const result = parse(
    buildXlsx({
      'PO Cantiga': tab('PO Cantiga', [
        order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax '.repeat(21).trim(), '100 ml', 40),
        order(2, `PO.002/CNTG/${'X'.repeat(100)}`, 46343, 46346, 'Probiomax', '100 ml', 40),
      ]),
    }),
  )
  assert.deepEqual(result.problems, ['PO Cantiga baris 5: produk lebih dari 200 karakter.', 'PO Cantiga baris 6: nomor PO lebih dari 100 karakter.', 'Tidak ada baris PO yang terbaca.'])
})

test('nomor PO yang hanya beda huruf besar-kecil dianggap ganda, sama seperti database', () => {
  const result = parse(
    buildXlsx({
      'PO Cantiga': tab('PO Cantiga', [
        order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', 450),
        order(2, 'po.001/cntg/flexo/2026', 46343, 46346, 'Probiomax', '500 ml', 375),
      ]),
    }),
  )
  assert.ok(result.problems.includes('PO Cantiga baris 6: nomor po.001/cntg/flexo/2026 ganda untuk produsen yang sama.'), result.problems.join(' | '))
})

test('nomor PO yang hanya beda nol di depan dianggap ganda', () => {
  const rows = [order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '100 ml', 450), order(2, 'PO.0001/CNTG/FLEXO/2026', 46343, 46346, 'Probiomax', '500 ml', 375)]
  const result = parse(buildXlsx({ 'PO Cantiga': tab('PO Cantiga', rows) }))
  assert.ok(result.problems.includes('PO Cantiga baris 6: nomor PO.0001/CNTG/FLEXO/2026 ganda untuk produsen yang sama.'), result.problems.join(' | '))
})

test('judul kolom berganti baris atau berspasi ganda tetap dikenali, isi sel hanya di-trim', () => {
  const header = HEADER.map(cell => (cell === 'No. Purchase Order' ? 'No. Purchase\nOrder' : cell === 'Tanggal Actual Penerbitan PO' ? 'Tanggal Actual\nPenerbitan PO' : cell === 'Qty Purchase Order' ? 'Qty  Purchase Order' : cell))
  const result = parse(buildXlsx({ 'PO Cantiga': [header, order(1, 'PO.001/CNTG/FLEXO/2026', 46343, 46346, ' Probiomax\nPlus ', '100 ml', 450)] }))
  assert.deepEqual(result.problems, [])
  assert.deepEqual([result.content.orders[0]?.issued, result.content.orders[0]?.product], ['2026-11-17', 'Probiomax\nPlus'])
})

test('kolom opsional yang hilang memberi peringatan sekali per file, Ukuran Kardus bukan Varian', () => {
  const header = HEADER.filter(cell => cell !== 'Varian Produk' && cell !== 'Kode SKU')
  const row = (number: string): FixtureCell[] => [1, number, null, 46343, 46346, 'Probiomax', PRICE, 450, PRICE, null, null, 'L']
  const result = parse(buildXlsx({ 'PO Cantiga': [header, row('PO.001/CNTG/FLEXO/2026')], 'PO Tiga Berkah': [header, row('PO.001/TBBS/FLEXO/2026')] }))
  const expected = ['Kolom Kode SKU tidak ditemukan di berkas; nilai lama dipakai.', 'Kolom Varian tidak ditemukan di berkas; nilai lama dipakai.']
  assert.deepEqual(result.missingColumns, expected)
  assert.deepEqual(
    result.warnings.filter(warning => warning.includes('tidak ditemukan di berkas')),
    expected,
  )
  assert.deepEqual(
    result.content.orders.map(item => item.variant),
    ['', ''],
  )
})

test('Ukuran Karton dan Ukuran Dus dibaca sebagai ukuran kardus, bukan Varian', () => {
  for (const label of ['Ukuran Karton', 'Ukuran Dus']) {
    const header = HEADER.filter(cell => cell !== 'Varian Produk').map(cell => (cell === 'Ukuran Kardus' ? label : cell))
    const row: FixtureCell[] = [1, 'PO.001/CNTG/FLEXO/2026', null, 46343, 46346, 'Probiomax', null, PRICE, 450, PRICE, null, null, 'L']
    const result = parse(buildXlsx({ 'PO Cantiga': [header, row] }))
    const first = result.content.orders[0]
    assert.deepEqual([first?.variant, first?.fileBox.box, result.missingColumns.includes('Kolom Varian tidak ditemukan di berkas; nilai lama dipakai.')], ['', 'L', true], label)
  }
})

test('laporan tab: tab PO dengan jumlah PO dan tab yang dilewati', () => {
  assert.deepEqual(parse(fixture).tabs, {
    read: [
      { name: 'PO Cantiga', orders: 1 },
      { name: 'PO SJB', orders: 0 },
      { name: 'PO Tiga Berkah', orders: 1 },
      { name: 'PO Maggot Oil', orders: 0 },
    ],
    skipped: ['Ringkasan'],
  })
})

test('CSV Master PO: tab bernama file, produsen dari kode di nomor PO', () => {
  const csv = [HEADER, order(1, 'PO.001/CNTG/FLEXO/2026', '17-11-2026', '20-11-2026', 'Probiomax', '100 ml', 450)].map(row => row.map(cell => (cell === null ? '' : String(cell))).join(';')).join('\n')
  const result = parseMasterPo(readWorkbook('Master PO Desember.csv', new TextEncoder().encode(csv)), producers)
  assert.deepEqual(result.tabs, { read: [{ name: 'Master PO Desember', orders: 1 }], skipped: [] })
  assert.equal(result.content.orders[0]?.producerId, 'cantiga')
})
