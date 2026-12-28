import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sopOf } from '@/domain/sop/catalog'
import { sopCartonRows, sopTableDiffers, type SopCartonRow } from '@/domain/sop/sop-table'

const row = (packageName: string, size: string, perBox: number, box: SopCartonRow['box']): SopCartonRow => ({ package: packageName, size, box, perBox, layout: '', layer: '', partition: '' })

const STANDARD = [row('Botol Fliptop', '100 ml', 168, 'Kardus XL'), row('Botol Fliptop', '25 ml ("Fliptop 30ml")', 270, 'Kardus L'), row('Botol Tetes', '15 ml', 405, 'Kardus L'), row('Botol Tetes', '30 ml', 154, 'Kardus L')]

const shown = (rows: SopCartonRow[]) => rows.map(item => [item.package, item.perBox, item.box])

const LOGISTO_ROWS = [
  ['Botol Fliptop', 117, 'Kardus Logisto'],
  ['Botol Tetes', 135, 'Kardus Logisto'],
  ['Botol Tetes', 70, 'Kardus Logisto'],
]

test('Admin Logisto melihat isi kardus Logisto menggantikan baris 03B yang sama', () => {
  const rows = sopCartonRows(STANDARD, 'admin', 8)
  assert.deepEqual(shown(rows), [['Botol Fliptop', 168, 'Kardus XL'], ...LOGISTO_ROWS])
  assert.equal(rows[1]?.layout, '9 baris × 13 botol, 1 tingkat')
})

test('Admin vendor lain hanya melihat 03B, Superadmin melihat keduanya', () => {
  assert.deepEqual(sopCartonRows(STANDARD, 'admin', 2), STANDARD)
  assert.deepEqual(sopCartonRows(STANDARD, 'admin', null), STANDARD)
  assert.deepEqual(shown(sopCartonRows(STANDARD, 'superadmin', null)), [...shown(STANDARD), ...LOGISTO_ROWS])
})

test('tanpa 03B tabel tetap kosong supaya pesan belum diimpor muncul', () => {
  assert.deepEqual(sopCartonRows([], 'superadmin', null), [])
  assert.deepEqual(sopCartonRows([], 'admin', 8), [])
})

test('baris Logisto tidak dibandingkan dengan tabel dokumen SOP 03B', () => {
  assert.equal(sopTableDiffers({ package: 'Botol Fliptop', size: '25 ml', perBox: 117, box: 'Kardus Logisto' }), '')
  assert.equal(sopTableDiffers({ package: 'Botol Fliptop', size: '25 ml', perBox: 117, box: 'Kardus L' }), 'SOP: 270 per Kardus L')
})

test('SOP Packing Kardus menyebut kardus Logisto', () => {
  assert.ok(sopOf('sop-karton').sections[0]?.items.includes('Kardus L (36 × 21,5 × 20 cm) dan XL (46 × 26 × 28 cm) dipakai semua produsen. Logisto juga punya kardus sendiri (31,5 × 22 × 9 cm).'))
})
