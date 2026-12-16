import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SOPS, sopOf, sopsForPage, sopsForRole, type Sop } from '@/domain/sop/catalog'
import { documentLinkShown, documentOf, SOURCE_DOCUMENTS } from '@/domain/sop/documents'
import { SOP_CARTON_TABLE, sopTableDiffers } from '@/domain/sop/sop-table'

const ids = (sops: readonly Sop[]) => sops.map(sop => sop.id)

test('Superadmin melihat enam SOP, Admin empat, Staf hanya Cetak Label', () => {
  assert.deepEqual(ids(sopsForRole('superadmin')), ['sop-karton', 'sop-bn', 'sop-barcode', 'sop-label', 'sop-distribusi', 'sop-kirim'])
  assert.deepEqual(ids(sopsForRole('admin')), ['sop-karton', 'sop-bn', 'sop-barcode', 'sop-label'])
  assert.deepEqual(ids(sopsForRole('staff')), ['sop-label'])
})

test('SOP laman ini mengikuti peran dan path', () => {
  assert.deepEqual(ids(sopsForPage('superadmin', '/po')), ['sop-karton', 'sop-bn', 'sop-label'])
  assert.deepEqual(ids(sopsForPage('superadmin', '/produsen')), ['sop-bn', 'sop-barcode', 'sop-label', 'sop-distribusi'])
  assert.deepEqual(ids(sopsForPage('superadmin', '/data')), ['sop-distribusi'])
  assert.deepEqual(ids(sopsForPage('admin', '/po')), ['sop-karton', 'sop-bn', 'sop-label'])
  assert.deepEqual(ids(sopsForPage('admin', '/packing')), ['sop-karton', 'sop-bn', 'sop-label'])
  assert.deepEqual(ids(sopsForPage('staff', '/packing')), ['sop-label'])
  for (const [role, path] of [['admin', '/station'], ['admin', '/data'], ['superadmin', '/sop'], ['staff', '/']] as const) assert.deepEqual(ids(sopsForPage(role, path)), [], `${role} ${path}`)
})

test('teks SOP sama dengan prototipe', () => {
  assert.equal(sopOf('sop-karton').sections[0]?.items[0], 'Pilih baris sesuai produk dan ukuran di tabel susunan.')
  assert.equal(sopOf('sop-bn').sections[0]?.items[0], 'Format: PP/M/YYMMDD-NN. Contoh: BN:PXU/1/261117-01.')
  assert.equal(sopOf('sop-distribusi').summary, 'SOP-BRAND-001 versi 1.2. Alur file label dari Designer ke vendor.')
  assert.equal(sopOf('sop-kirim').summary, 'Belum ditemukan di Drive. Tambahkan link dokumen di Impor Data bila dokumennya sudah ada.')
  assert.deepEqual([sopOf('sop-kirim').ready, sopOf('sop-kirim').sections], [false, []])
  assert.deepEqual(SOPS.map(sop => sop.sections.length), [2, 5, 2, 4, 2, 0])
})

test('sembilan dokumen, delapan bertautan, setiap SOP punya dokumen', () => {
  assert.deepEqual(SOURCE_DOCUMENTS.map(document => document.id), ['sop-karton', 'sop-bn', 'sop-barcode', 'sop-label', 'sop-distribusi', 'layout-label', 'template-label', 'template-po', 'sop-kirim'])
  assert.deepEqual(SOURCE_DOCUMENTS.filter(document => document.link).map(document => document.id), ['sop-karton', 'sop-bn', 'sop-barcode', 'sop-label', 'sop-distribusi', 'layout-label', 'template-label', 'template-po'])
  assert.deepEqual([documentOf('template-po')?.file, documentOf('sop-kirim')?.use, documentOf('sop-label')?.sourceDate], ['kop.jpg (kop surat jalan Bluecore)', 'Serah terima ke Flexofast', '2026-11-26'])
  for (const sop of SOPS) assert.ok(documentOf(sop.id), sop.id)
})

test('Lihat dokumen di artikel SOP hanya untuk Google Docs dan Drive', () => {
  for (const link of ['https://docs.google.com/document/d/abc/edit', 'https://drive.google.com/drive/folders/abc', 'https://drive.google.com/file/d/abc/view']) assert.equal(documentLinkShown(link), true, link)
  for (const link of ['', 'https://docs.google.com/spreadsheets/d/abc/edit', 'http://docs.google.com/document/d/abc/edit', 'https://example.com/document/abc']) assert.equal(documentLinkShown(link), false, link)
})

test('selisih 03B dengan tabel dokumen SOP', () => {
  assert.equal(SOP_CARTON_TABLE.length, 11)
  assert.equal(sopTableDiffers({ package: 'Botol Agro', size: '500 ml', perBox: 15, box: 'Kardus L' }), '')
  assert.equal(sopTableDiffers({ package: 'Botol Agro', size: '500 ml', perBox: 12, box: 'Kardus L' }), 'SOP: 15 per Kardus L')
  assert.equal(sopTableDiffers({ package: 'Botol Agro', size: '1 L', perBox: 15, box: 'Kardus L' }), 'SOP: 15 per Kardus XL')
  assert.equal(sopTableDiffers({ package: 'Bag/Sachet Aluvo', size: '10g × 10pcs (1 pak)', perBox: 20, box: 'Kardus XL' }), 'SOP: 30 per Kardus XL')
  assert.equal(sopTableDiffers({ package: 'Bag/Sachet Aluvo', size: '10 g', perBox: 20, box: 'Kardus XL' }), '')
  assert.equal(sopTableDiffers({ package: 'Kaleng', size: '85 gr', perBox: 75, box: 'Kardus L' }), '')
})
