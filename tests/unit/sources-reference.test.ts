import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseEan13 } from '@/domain/sources/ean'
import { parseKarton03b } from '@/domain/sources/karton'
import { parseKode } from '@/domain/sources/kode'
import { readWorkbook } from '@/server/sources/workbook'
import { buildXlsx, type FixtureCell } from '../support/xlsx'

const EAN_HEADER: FixtureCell[] = [null, 'No', 'Brand', 'Manufacture', 'Category', 'Nama Product', 'Size', 'Kode (Negara)', 'KODE BARCODE', 'GAMBAR PRODUCT']
const eanRow = (no: number, name: string, size: string, barcode: string): FixtureCell[] => [8992014100024, no, 'Bluecore', 'Sri Jaya', 'Supplemen', name, size, 899, barcode, null]

const eanFixture = buildXlsx({
  'ALL BARCODE': [EAN_HEADER, eanRow(11, 'AminoGrow', '500 ml', '899-1-004-0500-11'), eanRow(12, 'AminoGrow', '1000 ml', '899-1-004-1000-1'), eanRow(1, 'Max Oil ', '100 ml', '899-1-001-0100-1')],
  Cantiga: [EAN_HEADER, eanRow(53, 'SS Umpang Mancing - Deep Sea', '85 gr', '532-2-035-0085-4')],
})

test('EAN-13 susunan asli: tanpa Kode PPP, barcode bertanda hubung, hanya tab ALL BARCODE', () => {
  const result = parseEan13(readWorkbook('Master EAN-13.xlsx', eanFixture))
  assert.deepEqual(result.problems, [])
  assert.deepEqual(result.content.products, [
    { ean13: '8991004050011', name: 'AminoGrow', size: '500 ml', code: null, producerName: 'Sri Jaya' },
    { ean13: '8991004100013', name: 'AminoGrow', size: '1000 ml', code: null, producerName: 'Sri Jaya' },
    { ean13: '8991001010018', name: 'Max Oil', size: '100 ml', code: null, producerName: 'Sri Jaya' },
  ])
})

test('EAN-13: tab BARCODE dipakai lebih dulu dan tab Arsip diabaikan', () => {
  const archived: FixtureCell[][] = [EAN_HEADER, eanRow(1, 'Versi Lama', '10 ml', '899-1-001-0100-1')]
  const current: FixtureCell[][] = [EAN_HEADER, eanRow(1, 'FishBond', '10 gr', '899-8-018-0010-3')]
  const books: Array<Record<string, FixtureCell[][]>> = [
    { 'Arsip - ALL BARCODE': archived, Ringkasan: archived, BARCODE: current },
    { 'ALL BARCODE': archived, ' Barcode ': current },
    { ' arsip 2025': archived, 'ALL BARCODE': current },
    { 'ARSIP BARCODE': archived, Produk: current },
  ]
  for (const book of books) {
    const result = parseEan13(readWorkbook('Master EAN-13.xlsx', buildXlsx(book)))
    assert.deepEqual([result.problems, result.content.products.map(product => product.ean13)], [[], ['8998018001039']], Object.keys(book).join(', '))
  }
  assert.match(parseEan13(readWorkbook('ean.xlsx', buildXlsx({ 'Arsip - ALL BARCODE': archived }))).problems[0] ?? '', /Tabel EAN-13 tidak ditemukan/)
})

test('EAN-13: kode Cek dilewati dengan peringatan, kode lain yang tidak sah tetap ditolak', () => {
  const book = buildXlsx({ BARCODE: [EAN_HEADER, eanRow(1, 'Magalarva', '', 'Cek'), eanRow(2, 'Magalarva', '1 kg', '899-6-036-cek ukuran'), eanRow(3, 'AminoGrow', '500 ml', '899-1-004-0500-11'), eanRow(4, 'Rusak', '1 ml', '899-1-004')] })
  const result = parseEan13(readWorkbook('ean.xlsx', book))
  assert.deepEqual(result.content.products.map(product => product.name), ['AminoGrow'])
  assert.deepEqual(result.warnings, ['BARCODE baris 2: Magalarva berkode "Cek", dilewati sampai barcode-nya diisi.', 'BARCODE baris 3: Magalarva 1 kg berkode "899-6-036-cek ukuran", dilewati sampai barcode-nya diisi.'])
  assert.deepEqual(result.problems, ['BARCODE baris 5: kode 899-1-004 bukan EAN-13 yang sah.'])
})

test('baris baru dan spasi ganda di nama produk dirapikan', () => {
  const book = buildXlsx({ 'ALL BARCODE': [EAN_HEADER, eanRow(1, 'SuperStrike\nIndukan  Salmon', '30 gr', '899-3-031-0030-5')] })
  assert.equal(parseEan13(readWorkbook('ean.xlsx', book)).content.products[0]?.name, 'SuperStrike Indukan Salmon')
})

test('kolom Kode PPP dipakai bila ada', () => {
  const book = buildXlsx({ Produk: [['Nama Product', 'Size', 'Kode PPP', 'Kode Barcode'], ['AminoGrow', '500 ml', 'ag', '8991004050011']] })
  assert.equal(parseEan13(readWorkbook('ean.xlsx', book)).content.products[0]?.code, 'AG')
})

test('barcode tidak sah dan EAN yang dipakai dua produk menjadi masalah', () => {
  const book = buildXlsx({ 'ALL BARCODE': [EAN_HEADER, eanRow(1, 'AminoGrow', '500 ml', '899-1-004-0500-11'), eanRow(2, 'Rusak', '1 ml', '899-1-004'), eanRow(3, 'Kembar', '500 ml', '8991004050011')] })
  const result = parseEan13(readWorkbook('ean.xlsx', book))
  assert.ok(result.problems.includes('ALL BARCODE baris 3: kode 899-1-004 bukan EAN-13 yang sah.'))
  assert.ok(result.problems.includes('8991004050011 dipakai dua produk: AminoGrow 500 ml dan Kembar 500 ml.'))
})

test('EAN-13 tanpa kolom wajib', () => {
  assert.deepEqual(parseEan13(readWorkbook('ean.xlsx', buildXlsx({ Prompt: [['Prompt GPT']] }))).problems, ['Tabel EAN-13 tidak ditemukan. Butuh kolom Nama Product, Size, dan Kode Barcode.'])
})

const kodeFixture = buildXlsx({
  'Kode Produk': [['Kode PPP', 'Nama produk'], ['MO', 'Max Oil'], ['PX', 'Probiomax'], ['AG', 'AminoGrow'], ['PIHKO', 'Pelet Ikan Hias Kecil Original'], ['Nama produk 035, 037, dan 038 belum final', null]],
  'Kode Manufacturer': [['Kode M', 'Manufacturer'], [1, 'Imam/Sri Jaya'], [2, 'Agroboost/Cantiga'], [{ raw: '7.0' }, 'PT. Darma Inter Pharm']],
})

test('Kode Produk: 7.0 dibaca 7 dan baris catatan dilewati', () => {
  const result = parseKode(readWorkbook('Kode Produk dan Manufacturer.xlsm', kodeFixture))
  assert.deepEqual(result.problems, [])
  assert.deepEqual(result.content.manufacturers.at(-1), { m: 7, name: 'PT. Darma Inter Pharm' })
  assert.deepEqual(
    result.content.codes.map(code => code.code),
    ['MO', 'PX', 'AG', 'PIHKO'],
  )
})

test('Kode Produk: kode ganda, kode bukan huruf, dan tab yang hilang', () => {
  const book = buildXlsx({ 'Kode Produk': [['Kode PPP', 'Nama produk'], ['MO', 'Max Oil'], ['MO', 'Max Oil Lain'], ['M1', 'Salah']] })
  const result = parseKode(readWorkbook('kode.xlsx', book))
  assert.ok(result.problems.includes('Kode produk MO ganda.'))
  assert.ok(result.problems.includes('Kode produk M1 harus 2–6 huruf.'))
  assert.ok(result.problems.includes('Tab Kode Manufacturer tidak ditemukan (kolom Kode M dan Manufacturer).'))
})

const KARTON_HEADER: FixtureCell[] = [
  null,
  'No',
  'Jenis kemasan / botol\n(03_Standar_Kemasan)',
  'Ukuran produk / size',
  'Dimensi produk\nP × L × T (cm)',
  'Produk yang memakai',
  'Isi per dus (pcs)',
  'Susunan dalam dus',
  'Tipe kardus',
  'Spesifikasi kardus',
  'Layer',
  'Partisi',
  'Status',
]
const kartonRow = (pack: string, size: string, users: string, perBox: FixtureCell, box: string): FixtureCell[] => [null, 1, pack, size, '4,90 × 4,90 × 10,25', users, perBox, '2 lapis × 45 pcs (9 × 5)', box, 'Double wall', '-', '1 single, tegak', 'Done']
const kartonTitle: FixtureCell[][] = [[null, '03B · STANDAR KARTON / KARDUS'], [null, 'Standar kardus (P × L × T, cm)'], [], [], [null, 'A. ISI PER DUS PER JENIS KEMASAN']]
const sectionB: FixtureCell[][] = [[], [null, 'Produk / paket', 'Bubble wrap'], [null, 'Agro 100ml', '2 lapis']]

const kartonFixture = buildXlsx({
  '02_Data_Produk': [['Isi per dus', 'Ukuran', 'Kemasan', 'Kardus']],
  '03B_Standar_Karton': [
    ...kartonTitle,
    KARTON_HEADER,
    kartonRow('Botol Agro', '100 ml', 'MaxOil, ProbioMax, AquaCure', 90, 'Kardus XL'),
    kartonRow('Botol Agro', '500 ml', 'MaxOil, ProbioMax', { raw: '15.0' }, 'Kardus L'),
    kartonRow('Botol Zam Zam', '55 gr', 'Pelet Ikan Hias Kecil Original, Pelet Ikan Hias Kecil Premium', { raw: '198.0' }, 'Kardus XL'),
    ...sectionB,
  ],
})

test('03B: angka 15.0 terbaca, nama pemakai dipecah, bagian lain tab dilewati', () => {
  const result = parseKarton03b(readWorkbook('03B.xlsx', kartonFixture))
  assert.deepEqual(result.problems, [])
  assert.deepEqual(
    result.content.rows.map(row => [row.package, row.size, row.perBox, row.box]),
    [
      ['Botol Agro', '100 ml', 90, 'Kardus XL'],
      ['Botol Agro', '500 ml', 15, 'Kardus L'],
      ['Botol Zam Zam', '55 gr', 198, 'Kardus XL'],
    ],
  )
  assert.deepEqual(result.content.rows[2]?.users, ['Pelet Ikan Hias Kecil Original', 'Pelet Ikan Hias Kecil Premium'])
  assert.equal(result.content.rows[0]?.package, 'Botol Agro')
  assert.equal(result.content.rows[0]?.layer, '')
})

test('03B: baris berisi angka tetapi tanpa kardus L atau XL menjadi masalah', () => {
  const book = buildXlsx({
    '03B_Standar_Karton': [
      ...kartonTitle,
      KARTON_HEADER,
      kartonRow('Botol Agro', '100 ml', 'MaxOil', 90, 'Kardus XL'),
      kartonRow('Botol Agro', '250 ml', 'AquaCure', 24, 'Kardus L'),
      kartonRow('Botol Agro', '500 ml', 'MaxOil', 15, 'Kardus L'),
      kartonRow('Pouch Ziplock', '50 gr', 'Pelet Ikan Hias Kecil 50 gr', 24, ''),
    ],
  })
  assert.ok(parseKarton03b(readWorkbook('03B.xlsx', book)).problems.includes('03B_Standar_Karton baris 10: Pouch Ziplock 50 gr harus memakai Kardus L atau XL dengan isi bilangan bulat.'))
})

test('03B: Kardus Logisto bukan bagian 03B, tetap ditolak', () => {
  const book = buildXlsx({ '03B': [['Jenis kemasan', 'Ukuran', 'Isi per karton', 'Kardus'], ['Botol Fliptop', '25 ml', 117, 'Kardus Logisto']] })
  assert.deepEqual(parseKarton03b(readWorkbook('03b.xlsx', book)).problems[0], '03B baris 2: Botol Fliptop 25 ml harus memakai Kardus L atau XL dengan isi bilangan bulat.')
})

test('03B tidak ditemukan', () => {
  assert.deepEqual(parseKarton03b(readWorkbook('03B.xlsx', buildXlsx({ '00_Panduan': [['Panduan']] }))).problems, ['Tabel 03B tidak ditemukan. Butuh kolom Jenis kemasan, Ukuran, Isi per karton, dan Kardus.'])
})

test('EAN-13: produk tanpa barcode diberi peringatan, barcode tanpa nama produk menjadi masalah', () => {
  const book = buildXlsx({ 'ALL BARCODE': [EAN_HEADER, eanRow(1, 'AminoGrow', '500 ml', '899-1-004-0500-11'), eanRow(2, 'Rencana Baru', '250 ml', ''), eanRow(3, '', '', '8991004100013')] })
  const result = parseEan13(readWorkbook('ean.xlsx', book))
  assert.deepEqual(result.warnings, ['ALL BARCODE baris 3: Rencana Baru 250 ml belum punya kode barcode, dilewati.'])
  assert.deepEqual(result.problems, ['ALL BARCODE baris 4: nama produk kosong untuk kode 8991004100013.'])
})

test('Kode Produk: nomor manufacturer ganda dan nama terlalu panjang menjadi masalah', () => {
  const book = buildXlsx({ 'Kode Produk': [['Kode PPP', 'Nama produk'], ['MO', 'Max Oil']], 'Kode Manufacturer': [['Kode M', 'Manufacturer'], [2, 'Agroboost/Cantiga'], [2, 'Cantiga Lain'], [3, 'x'.repeat(201)]] })
  assert.deepEqual(parseKode(readWorkbook('kode.xlsx', book)).problems, ['Kode manufacturer 2 ganda.', 'Kode manufacturer 3: nama lebih dari 200 karakter.'])
})

test('EAN-13: Kode PPP yang bukan 2–6 huruf menjadi masalah', () => {
  const book = buildXlsx({ Produk: [['Nama Product', 'Size', 'Kode PPP', 'Kode Barcode'], ['Probiomax', '500 ml', 'PROBIOMAX', '8991002050020']] })
  assert.deepEqual(parseEan13(readWorkbook('ean.xlsx', book)).problems, ['Produk baris 2: Kode PPP PROBIOMAX harus 2–6 huruf.'])
})

test('teks yang melebihi panjang kolom menjadi masalah dengan nomor baris', () => {
  const longName = 'Probiomax '.repeat(21).trim()
  const ean = buildXlsx({ 'ALL BARCODE': [EAN_HEADER, eanRow(1, longName, '500 ml', '8991002050020')] })
  assert.deepEqual(parseEan13(readWorkbook('ean.xlsx', ean)).problems, ['ALL BARCODE baris 2: nama produk lebih dari 200 karakter.'])
  const karton = buildXlsx({ '03B_Standar_Karton': [...kartonTitle, KARTON_HEADER, kartonRow('Botol Agro', '500 ml', 'ProbioMax', 15, 'Kardus L').map((cell, index) => (index === 7 ? 'x'.repeat(256) : cell))] })
  assert.deepEqual(parseKarton03b(readWorkbook('03b.xlsx', karton)).problems, ['03B_Standar_Karton baris 7: susunan lebih dari 255 karakter.', 'Tidak ada baris standar kardus yang terbaca.'])
})

const weightFixture = (extra: Array<[string, FixtureCell[]]>) =>
  buildXlsx({
    '03B_Standar_Karton': [
      [null, 'No', 'Jenis kemasan / botol', 'Ukuran produk / size', 'Produk yang memakai', 'Isi per dus (pcs)', 'Tipe kardus', 'Status', 'Total berat isi per dus (kg)', ...extra.map(([title]) => title)],
      [null, 1, 'Botol Agro', '500 ml', 'MaxOil', 15, 'Kardus L', 'Done', 9.9, ...extra.map(([, cells]) => cells[0] ?? null)],
      [null, 2, 'Botol Agro', '100 ml', 'MaxOil', 90, 'Kardus XL', 'Done', 9.9, ...extra.map(([, cells]) => cells[1] ?? null)],
      [null, 3, 'Botol Zam Zam', '55 gr', 'MaxOil', 198, 'Kardus XL', 'Done', 9.9, ...extra.map(([, cells]) => cells[2] ?? null)],
    ],
  })

const weightsOf = (extra: Array<[string, FixtureCell[]]>) => parseKarton03b(readWorkbook('03B.xlsx', weightFixture(extra)))

test('03B: berat dari kolom Gross, sel kosong dan di luar batas diberi peringatan', () => {
  const result = weightsOf([['Gross (kg)', [12.55, null, '12550']]])
  assert.deepEqual(result.problems, [])
  assert.deepEqual([result.content.rows.map(row => row.weightGrams), result.content.weightColumn], [[12550, null, null], true])
  assert.deepEqual(result.warnings, ['03B_Standar_Karton baris 4: berat 12550 di luar 0,05–60 kg, dianggap kosong.', '2 baris belum punya Gross (kg): sel berat di label dibiarkan kosong (kg) untuk ditulis tangan.'])
})

test('03B: kolom Berat kardus didahulukan dari Gross; kolom Total berat isi tidak dipakai', () => {
  const result = weightsOf([['Gross (kg)', [1, 1, 1]], ['Berat kardus (kg)', [12.55, 11.2, 3.5]]])
  assert.deepEqual([result.content.rows.map(row => row.weightGrams), result.warnings], [[12550, 11200, 3500], []])
})

test('03B tanpa kolom berat: semua berat kosong dan nilai lama dipakai', () => {
  const result = weightsOf([])
  assert.deepEqual([result.content.rows.map(row => row.weightGrams), result.content.weightColumn, result.warnings], [[null, null, null], false, ['Kolom Gross (kg) tidak ditemukan di berkas; nilai lama dipakai.']])
})
