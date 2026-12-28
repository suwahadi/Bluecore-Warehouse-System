import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { JobSnapshot } from '@/domain/po/status'
import type { DerivedOrder } from '@/domain/sources/derive'
import { carryCartonWeights, type CartonRow } from '@/domain/sources/karton'
import type { SourceOrder } from '@/domain/sources/types'
import { diffRows, diffView, isSourceKind, lockViolations, rowsOf, SOURCE_INFO, SOURCE_KINDS } from '@/domain/sources/versions'

const orderA: SourceOrder = {
  producerId: 'cantiga',
  no: 1,
  number: 'PO.001/CNTG/FLEXO/2026',
  planned: '',
  issued: '2026-11-17',
  deadline: '2026-11-26',
  product: 'Probiomax',
  variant: '100 ml',
  sku: '',
  qty: 450,
  fileBox: { perBox: 90, box: 'XL (46 x 26 x 28 cm)' },
}
const orderB: SourceOrder = { ...orderA, no: 2, number: 'PO.002/CNTG/FLEXO/2026', variant: '500 ml', qty: 375 }
const derivedA: DerivedOrder = { ...orderA, origin: 'file', ean13: '8991002010024', code: 'PX', perBox: 90, box: 'Kardus XL', cartonWeightGrams: null, issues: [] }
const snapshotA: JobSnapshot = { number: derivedA.number, product: derivedA.product, variant: derivedA.variant, ean13: derivedA.ean13, code: derivedA.code, qty: derivedA.qty, issued: derivedA.issued, perBox: derivedA.perBox, box: derivedA.box }

test('empat sumber dengan nama dan kegunaan dari prototipe', () => {
  assert.deepEqual([...SOURCE_KINDS], ['ean', 'karton', 'kode', 'po'])
  assert.deepEqual(SOURCE_INFO.po, { name: 'Master PO', file: 'MASTER PO - November.xlsm', use: 'PO, produsen, dan jumlah per produk' })
  assert.equal(SOURCE_INFO.karton.use, 'Isi per kardus dan total kardus PO')
  assert.equal(isSourceKind('harga'), false)
  assert.equal(isSourceKind('po'), true)
})

test('ringkasan perubahan membandingkan semua kolom sumber', () => {
  const result = diffRows(rowsOf('po', { orders: [{ ...orderA, origin: 'file' }] }), rowsOf('po', { orders: [{ ...orderA, deadline: '2026-11-27', origin: 'file' }, { ...orderB, origin: 'file' }] }))
  assert.equal(result.summary, '1 baru, 1 berubah, 0 hilang')
  assert.equal(result.changed[0]?.label, 'PO.001/CNTG/FLEXO/2026 · Probiomax 100 ml')
})

test('perubahan nama produk saja tetap terhitung berubah', () => {
  const result = diffRows(rowsOf('po', { orders: [{ ...orderA, origin: 'file' }] }), rowsOf('po', { orders: [{ ...orderA, product: 'ProbioMax', origin: 'file' }] }))
  assert.equal(result.summary, '0 baru, 1 berubah, 0 hilang')
})

test('isi yang sama menghasilkan Tidak ada perbedaan', () => {
  const rows = rowsOf('kode', { codes: [{ code: 'MO', name: 'Max Oil' }], manufacturers: [{ m: 1, name: 'Imam/Sri Jaya' }] })
  assert.equal(diffRows(rows, rows).summary, 'Tidak ada perbedaan')
})

test('kunci: PO berlabel tercetak hanya boleh berubah deadline', () => {
  const locks = new Map([[`${derivedA.producerId}:${derivedA.number}`, { state: 'printed' as const, snapshot: snapshotA }]])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, deadline: '2026-12-01' }], locks).problems, [])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, qty: 1 }], locks).problems, [`${derivedA.number}: label kardus sudah dicetak, qty tidak bisa diubah.`])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, ean13: null, issued: '2027-01-02', perBox: 15 }], locks).problems, [
    `${derivedA.number}: label kardus sudah dicetak, produk, tahun terbit, isi kardus tidak bisa diubah.`,
  ])
  assert.deepEqual(lockViolations([derivedA], [], locks).problems, [`${derivedA.number}: label kardus sudah dicetak, PO tidak bisa dihapus.`])
})

test('kunci: PO yang baru punya BN dan ED boleh berubah dengan peringatan', () => {
  const locks = new Map([[`${derivedA.producerId}:${derivedA.number}`, { state: 'prepared' as const, snapshot: snapshotA }]])
  const result = lockViolations([derivedA], [{ ...derivedA, qty: 500 }], locks)
  assert.deepEqual(result.problems, [])
  assert.deepEqual(result.warnings, [`${derivedA.number}: tanggal produksi sudah diisi admin. PO menjadi Perlu review sampai BN dan ED disimpan ulang.`])
})

test('kunci membandingkan PO dengan salinan beku, termasuk nama, varian, dan kode produk', () => {
  const printed = new Map([[`${derivedA.producerId}:${derivedA.number}`, { state: 'printed' as const, snapshot: snapshotA }]])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, variant: '500 ml' }], printed).problems, [`${derivedA.number}: label kardus sudah dicetak, produk tidak bisa diubah.`])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, code: 'PB' }], printed).problems, [`${derivedA.number}: label kardus sudah dicetak, produk tidak bisa diubah.`])
  const prepared = new Map([[`${derivedA.producerId}:${derivedA.number}`, { state: 'prepared' as const, snapshot: { ...snapshotA, qty: 400 } }]])
  assert.deepEqual(lockViolations([derivedA], [derivedA], prepared).warnings, [`${derivedA.number}: tanggal produksi sudah diisi admin. PO menjadi Perlu review sampai BN dan ED disimpan ulang.`])
})

test('PO tercetak yang tidak tersentuh perubahan tidak menghalangi PO lain walau salinannya sudah berbeda', () => {
  const printed = new Map([[`${derivedA.producerId}:${derivedA.number}`, { state: 'printed' as const, snapshot: { ...snapshotA, perBox: 117 } }]])
  assert.deepEqual(lockViolations([derivedA], [derivedA], printed).problems, [])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, deadline: '2026-12-01' }], printed).problems, [])
  assert.deepEqual(lockViolations([derivedA], [{ ...derivedA, qty: 1 }], printed).problems, [`${derivedA.number}: label kardus sudah dicetak, qty, isi kardus tidak bisa diubah.`])
})

test('tanpa kunci tidak ada masalah maupun peringatan', () => {
  assert.deepEqual(lockViolations([derivedA], [], new Map()), { problems: [], warnings: [] })
})

test('03B dengan dua baris kemasan dan ukuran yang sama: kunci unik dan baris yang dihapus terhitung hilang', () => {
  const row = (perBox: number) => ({ package: 'Bag/Sachet Aluvo', size: '10 gr', perBox, box: 'Kardus XL' as const, status: 'Done', users: ['Bioblance'], layout: '', layer: '', partition: '' })
  const before = rowsOf('karton', { rows: [row(230), row(30)] })
  assert.equal(new Set(before.map(item => item.key)).size, 2)
  assert.equal(diffRows(before, rowsOf('karton', { rows: [row(230)] })).summary, '0 baru, 0 berubah, 1 hilang')
  assert.equal(diffRows(before, rowsOf('karton', { rows: [row(230), row(30)] })).summary, 'Tidak ada perbedaan')
})

test('tampilan perbedaan memotong daftar tetapi menyimpan jumlah sebenarnya', () => {
  const diff = diffRows(
    [
      { key: 'a', label: 'A', value: '1' },
      { key: 'b', label: 'B', value: '1' },
    ],
    [
      { key: 'a', label: 'A', value: '2' },
      { key: 'c', label: 'C', value: '1' },
      { key: 'd', label: 'D', value: '1' },
    ],
  )
  const view = diffView(diff, 1)
  assert.deepEqual(view.totals, { added: 2, changed: 1, removed: 1 })
  assert.deepEqual([view.added.length, view.changed, view.removed.length, view.summary], [1, [{ key: 'a', label: 'A', before: '1', after: '2' }], 1, '2 baru, 1 berubah, 1 hilang'])
})

const row = (pack: string, size: string, weightGrams: number | null | undefined): CartonRow => ({ package: pack, size, perBox: 15, box: 'Kardus L', status: 'Done', users: [], layout: '', layer: '', partition: '', weightGrams })

test('berat lama dibawa bila berkas atau versi belum punya kolom berat', () => {
  const previous = { rows: [row('Botol Agro', '500 ml', 12550), row('Botol Agro', '100 ml', 9800)], weightColumn: true }
  assert.deepEqual(carryCartonWeights({ rows: [row('Botol  agro', '500 ML', null), row('Jerigen', '5 L', null)], weightColumn: false }, previous).rows.map(item => item.weightGrams), [12550, null])
  assert.deepEqual(carryCartonWeights({ rows: [row('Botol Agro', '100 ml', undefined)] }, previous).rows.map(item => item.weightGrams), [9800])
  const withColumn = { rows: [row('Botol Agro', '500 ml', null)], weightColumn: true }
  assert.equal(carryCartonWeights(withColumn, previous), withColumn)
  assert.deepEqual(carryCartonWeights({ rows: [row('Botol Agro', '500 ml', null)], weightColumn: false }, null).rows.map(item => item.weightGrams), [null])
})

test('ringkasan baris 03B diawali berat, dan perubahan berat menjadi baris berubah', () => {
  const before = rowsOf('karton', { rows: [row('Botol Agro', '500 ml', null)] })
  const after = rowsOf('karton', { rows: [row('Botol Agro', '500 ml', 12550)] })
  assert.deepEqual([before[0]?.value.split(', ')[0], after[0]?.value.split(', ')[0]], ['berat belum diisi', 'berat 12,55 kg'])
  assert.equal(diffRows(before, after).summary, '0 baru, 1 berubah, 0 hilang')
})

test('nilai baris PO memuat Kode SKU, jadi Ganti SKU saja terhitung berubah', () => {
  const before = rowsOf('po', { orders: [{ ...orderA, origin: 'file' }] })
  const after = rowsOf('po', { orders: [{ ...orderA, sku: 'PX 100', origin: 'file' }] })
  assert.match(after[0]?.value ?? '', /SKU PX 100/)
  assert.equal(diffRows(before, after).summary, '0 baru, 1 berubah, 0 hilang')
})
