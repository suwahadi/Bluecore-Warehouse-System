import { test } from 'node:test'
import assert from 'node:assert/strict'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { readWorkbook } from '@/server/sources/workbook'
import { buildXlsx } from '../support/xlsx'

test('workbook buatan terbaca: shared string, angka mentah, dan sel kosong', () => {
  const book = readWorkbook('contoh.xlsx', buildXlsx({ 'PO Cantiga': [['No', 'Produk'], [{ raw: '1.0' }, 'Probiomax'], [null, 'Total Sisa']] }))
  assert.deepEqual(book.sheets[0], { name: 'PO Cantiga', rows: [['No', 'Produk'], [1, 'Probiomax'], [null, 'Total Sisa']] })
})

test('urutan tab mengikuti workbook', () => {
  const book = readWorkbook('contoh.xlsm', buildXlsx({ Ringkasan: [['A']], 'PO SJB': [['B']] }))
  assert.deepEqual(book.sheets.map(sheet => sheet.name), ['Ringkasan', 'PO SJB'])
})

test('file bukan Excel dan ekstensi lain ditolak dengan pesan jelas', () => {
  assert.throws(() => readWorkbook('rusak.xlsx', new TextEncoder().encode('bukan zip')), /File tidak bisa dibaca. Pastikan file Excel tidak rusak./)
  assert.throws(() => readWorkbook('data.pdf', new Uint8Array(4)), /Pakai file .xlsx, .xlsm, atau .csv./)
})

test('CSV dengan titik koma terbaca sebagai satu tab bernama file', () => {
  const book = readWorkbook('Master PO.csv', new TextEncoder().encode('No;Produk\n1;"Probiomax; 100 ml"\n'))
  assert.deepEqual(book.sheets[0], { name: 'Master PO', rows: [['No', 'Produk'], ['1', 'Probiomax; 100 ml']] })
})

test('CSV dengan koma dan tanda kutip ganda di dalam teks', () => {
  const book = readWorkbook('kode.csv', new TextEncoder().encode('Kode PPP,Nama produk\r\nMO,"Max ""Oil"""\r\n'))
  assert.deepEqual(book.sheets[0]?.rows, [['Kode PPP', 'Nama produk'], ['MO', 'Max "Oil"']])
})

test('entitas XML yang tidak sah dijawab pesan file tidak bisa dibaca', () => {
  const files = unzipSync(buildXlsx({ Data: [['PENANDA']] }))
  const strings = files['xl/sharedStrings.xml']
  assert.ok(strings)
  files['xl/sharedStrings.xml'] = strToU8(strFromU8(strings).replace('PENANDA', '&#x110000;'))
  assert.throws(() => readWorkbook('rusak.xlsx', zipSync(files)), /File tidak bisa dibaca. Pastikan file Excel tidak rusak./)
})

const declareSize = (zip: Uint8Array, name: string, size: number): Uint8Array => {
  const bytes = zip.slice()
  const view = new DataView(bytes.buffer)
  const nameAt = (offset: number, length: number) => strFromU8(bytes.subarray(offset, offset + length))
  for (let offset = 0; offset + 46 < bytes.length; offset++) {
    const signature = view.getUint32(offset, true)
    if (signature === 0x04034b50 && nameAt(offset + 30, view.getUint16(offset + 26, true)) === name) view.setUint32(offset + 22, size, true)
    if (signature === 0x02014b50 && nameAt(offset + 46, view.getUint16(offset + 28, true)) === name) view.setUint32(offset + 24, size, true)
  }
  return bytes
}

test('isi zip yang lebih besar dari ukuran tercatat ditolak, tidak dipotong diam-diam', () => {
  const rows = Array.from({ length: 200 }, (_, index) => [`Baris ${index}`, index])
  const zip = declareSize(buildXlsx({ Data: rows }), 'xl/worksheets/sheet1.xml', 64)
  assert.throws(() => readWorkbook('bohong.xlsx', zip), /File tidak bisa dibaca. Pastikan file Excel tidak rusak./)
  assert.equal(readWorkbook('jujur.xlsx', buildXlsx({ Data: rows })).sheets[0]?.rows.length, 200)
})

const WORKSHEET_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet'
const SHARED_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings'

type PackedSheet = { name: string; path: string; target: string; cells: string }

const packXlsx = (sheets: PackedSheet[], shared: { path: string; target: string | null; xml: string }): Uint8Array => {
  const relations = [
    ...sheets.map((sheet, index) => `<Relationship Id="rId${index + 1}" Type="${WORKSHEET_TYPE}" Target="${sheet.target}"/>`),
    ...(shared.target === null ? [] : [`<Relationship Id="rIdShared" Type="${SHARED_TYPE}" Target="${shared.target}"/>`]),
  ]
  const files: Record<string, Uint8Array> = {
    'xl/workbook.xml': strToU8(
      `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sheet, index) => `<sheet name="${sheet.name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships>${relations.join('')}</Relationships>`),
    [shared.path]: strToU8(shared.xml),
  }
  for (const sheet of sheets) files[sheet.path] = strToU8(`<worksheet><sheetData><row r="1">${sheet.cells}</row></sheetData></worksheet>`)
  return zipSync(files)
}

const plainSheet = (cells: string): PackedSheet => ({ name: 'Data', path: 'xl/worksheets/sheet1.xml', target: 'worksheets/sheet1.xml', cells })

test('shared string kosong <si/> tidak menggeser indeks, dan <si> beratribut terbaca', () => {
  const book = readWorkbook('a.xlsx', packXlsx([plainSheet('<c r="A1" t="s"><v>1</v></c><c r="B1" t="s"><v>2</v></c>')], { path: 'xl/sharedStrings.xml', target: null, xml: '<sst><si/><si count="1"><t>Kode SKU</t></si><si><t>Qty</t></si></sst>' }))
  assert.deepEqual(book.sheets[0]?.rows, [['Kode SKU', 'Qty']])
})

test('nilai <v> beratribut terbaca', () => {
  const book = readWorkbook('a.xlsx', packXlsx([plainSheet('<c r="A1"><v xml:space="preserve">450</v></c>')], { path: 'xl/sharedStrings.xml', target: null, xml: '<sst/>' }))
  assert.deepEqual(book.sheets[0]?.rows, [[450]])
})

test('worksheet dengan nama part bebas dan target absolut terbaca lewat rels', () => {
  const book = readWorkbook(
    'a.xlsx',
    packXlsx(
      [
        { name: 'PO Cantiga', path: 'xl/lembar/po.xml', target: '/xl/lembar/po.xml', cells: '<c r="A1" t="s"><v>0</v></c>' },
        { name: 'Ringkasan', path: 'xl/lembar/ringkasan.xml', target: 'lembar/ringkasan.xml', cells: '<c r="A1"><v>7</v></c>' },
      ],
      { path: 'xl/sharedStrings.xml', target: null, xml: '<sst><si><t>Produk</t></si></sst>' },
    ),
  )
  assert.deepEqual(
    book.sheets.map(sheet => [sheet.name, sheet.rows]),
    [
      ['PO Cantiga', [['Produk']]],
      ['Ringkasan', [[7]]],
    ],
  )
})

test('shared strings dibaca dari rels', () => {
  const book = readWorkbook('a.xlsx', packXlsx([plainSheet('<c r="A1" t="s"><v>0</v></c>')], { path: 'xl/teks.xml', target: 'teks.xml', xml: '<sst><si><t>Qty</t></si></sst>' }))
  assert.deepEqual(book.sheets[0]?.rows, [['Qty']])
})
