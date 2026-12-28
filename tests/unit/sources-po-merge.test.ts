import { test } from 'node:test'
import assert from 'node:assert/strict'
import { numberKeyOf } from '@/domain/po/number'
import type { JobSnapshot } from '@/domain/po/status'
import type { DerivedOrder } from '@/domain/sources/derive'
import { applyMasterPoPlan, AUDIT_LISTED_NUMBERS, conflictOutcome, mergeAudit, mergeConfirmation, planMasterPo, type MergeView } from '@/domain/sources/po-merge'
import type { OrderClosures } from '@/domain/sources/closed-orders'
import type { SourceOrder, StoredOrder } from '@/domain/sources/types'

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
const keyA = 'cantiga:PO.001/CNTG/FLEXO/2026'
const keyB = 'cantiga:PO.002/CNTG/FLEXO/2026'
const NONE: OrderClosures = new Map()
const stored = (order: SourceOrder, origin: StoredOrder['origin'] = 'file'): StoredOrder => ({ ...order, origin })
const derivedA: DerivedOrder = { ...orderA, origin: 'file', ean13: '8991002010024', code: 'PX', perBox: 90, box: 'Kardus XL', cartonWeightGrams: null, issues: [] }
const snapshotA: JobSnapshot = { number: derivedA.number, product: derivedA.product, variant: derivedA.variant, ean13: derivedA.ean13, code: derivedA.code, qty: derivedA.qty, issued: derivedA.issued, perBox: derivedA.perBox, box: derivedA.box }

test('rencana: PO baru, sama persis, dan berbeda per kolom urut kolom', () => {
  const plan = planMasterPo([stored(orderA), stored(orderB)], [orderA, { ...orderB, qty: 400, deadline: '2026-11-30' }, { ...orderA, no: 3, number: 'PO.003/CNTG/FLEXO/2026' }], NONE)
  assert.deepEqual(
    plan.added.map(item => item.number),
    ['PO.003/CNTG/FLEXO/2026'],
  )
  assert.equal(plan.same, 1)
  assert.deepEqual(plan.conflicts, [
    {
      key: keyB,
      number: 'PO.002/CNTG/FLEXO/2026',
      label: 'PO.002/CNTG/FLEXO/2026 · Probiomax 500 ml',
      changes: [
        { field: 'deadline', before: '2026-11-26', after: '2026-11-30' },
        { field: 'qty', before: '375', after: '400' },
      ],
    },
  ])
  assert.deepEqual([plan.protectedNumbers, plan.deleted], [[], []])
})

test('sel kosong di file tidak berbeda dan tidak menimpa', () => {
  const blank = { ...orderA, planned: '', deadline: '', sku: '', variant: '', qty: 500 }
  assert.deepEqual(
    planMasterPo([stored({ ...orderA, sku: 'PX' })], [blank], NONE).conflicts[0]?.changes.map(change => change.field),
    ['qty'],
  )
  const [result] = applyMasterPoPlan([stored({ ...orderA, sku: 'PX' })], [blank], new Set([keyA]), NONE, false)
  assert.deepEqual([result?.deadline, result?.sku, result?.variant, result?.qty], [orderA.deadline, 'PX', orderA.variant, 500])
})

test('teks dibandingkan persis, no tidak dibandingkan', () => {
  assert.deepEqual(planMasterPo([stored(orderA)], [{ ...orderA, variant: '100ml' }], NONE).conflicts[0]?.changes, [{ field: 'variant', before: '100 ml', after: '100ml' }])
  assert.equal(planMasterPo([stored(orderA)], [{ ...orderA, no: 9 }], NONE).same, 1)
})

test('Ganti mempertahankan no dan asal, urutan PO lama tetap', () => {
  const result = applyMasterPoPlan([stored({ ...orderA, no: 5 }, 'aplikasi'), stored(orderB)], [{ ...orderB, qty: 1 }, { ...orderA, deadline: '2026-12-01' }], new Set([keyA, keyB]), NONE, false)
  assert.deepEqual(
    result.map(item => [item.number, item.origin, item.no, item.qty, item.deadline]),
    [
      [orderA.number, 'aplikasi', 5, orderA.qty, '2026-12-01'],
      [orderB.number, 'file', 2, 1, orderB.deadline],
    ],
  )
})

test('Ganti pada produk, varian, atau Kode SKU mengosongkan EAN-13 pilihan; Ganti tanggal atau qty mempertahankannya', () => {
  const pinned: StoredOrder = { ...orderA, origin: 'aplikasi', ean13: '8992005050024' }
  assert.equal(applyMasterPoPlan([pinned], [{ ...orderA, sku: 'PX 100' }], new Set([keyA]), NONE, false)[0]?.ean13, null)
  assert.equal(applyMasterPoPlan([pinned], [{ ...orderA, qty: 999 }], new Set([keyA]), NONE, false)[0]?.ean13, '8992005050024')
})

test('Abaikan tidak mengubah kolom PO, tetapi isi per karton dan ukuran kardus file diperbarui', () => {
  const [ignored] = applyMasterPoPlan([stored(orderA)], [{ ...orderA, deadline: '2026-12-09', fileBox: { perBox: 12, box: 'L (36 x 21.5 x 20 cm)' } }], new Set(), NONE, false)
  assert.deepEqual([ignored?.deadline, ignored?.fileBox], [orderA.deadline, { perBox: 12, box: 'L (36 x 21.5 x 20 cm)' }])
  const [kept] = applyMasterPoPlan([stored(orderA)], [{ ...orderA, fileBox: { perBox: null, box: '' } }], new Set(), NONE, false)
  assert.deepEqual(kept?.fileBox, orderA.fileBox)
})

test('PO baru mendapat no terbesar + 1 per produsen dan masuk di akhir urut file', () => {
  const tbbs = { ...orderA, producerId: 'tbbs', number: 'PO.001/TBBS/FLEXO/2026', no: 3 }
  const result = applyMasterPoPlan(
    [stored({ ...orderA, no: 7 }), stored(tbbs)],
    [
      { ...orderA, no: 1, number: 'PO.010/CNTG/FLEXO/2026' },
      { ...tbbs, no: 1, number: 'PO.002/TBBS/FLEXO/2026' },
      { ...orderA, no: 2, number: 'PO.011/CNTG/FLEXO/2026' },
    ],
    new Set(),
    NONE,
    false,
  )
  assert.deepEqual(
    result.slice(2).map(item => [item.number, item.no, item.origin]),
    [
      ['PO.010/CNTG/FLEXO/2026', 8, 'file'],
      ['PO.002/TBBS/FLEXO/2026', 4, 'file'],
      ['PO.011/CNTG/FLEXO/2026', 9, 'file'],
    ],
  )
})

test('nomor yang sama dengan nol atau huruf berbeda adalah PO yang sama, tampilannya tetap yang tersimpan', () => {
  const current = stored({ ...orderA, number: 'PO.0047/CNTG/FLEXO/2026' })
  const file = { ...orderA, number: 'po.47/cntg/flexo/2026', qty: 12 }
  const plan = planMasterPo([current], [file], NONE)
  assert.deepEqual([plan.added.length, plan.conflicts[0]?.number, plan.conflicts[0]?.key], [0, 'PO.0047/CNTG/FLEXO/2026', 'cantiga:PO.0047/CNTG/FLEXO/2026'])
  const [result] = applyMasterPoPlan([current], [file], new Set(['cantiga:PO.0047/CNTG/FLEXO/2026']), NONE, false)
  assert.deepEqual([result?.number, result?.qty], ['PO.0047/CNTG/FLEXO/2026', 12])
})

const rejectedOnce = (...orders: StoredOrder[]): OrderClosures => new Map(orders.map(order => [numberKeyOf(order), { rejects: 1, deleted: null }]))
const deletedOnce = (order: StoredOrder, rejects = 0): OrderClosures => new Map([[numberKeyOf(order), { rejects, deleted: { number: order.number, order } }]])

test('PO yang pernah di-reject tidak ditawarkan Ganti dan tidak tertimpa', () => {
  const current = stored({ ...orderA, qty: 500, fileBox: { perBox: null, box: '' } })
  const plan = planMasterPo([current], [orderA], rejectedOnce(current))
  assert.deepEqual([plan.conflicts, plan.protectedNumbers, plan.same], [[], [current.number], 0])
  assert.deepEqual(applyMasterPoPlan([current], [orderA], new Set([keyA]), rejectedOnce(current), false), [current])
  assert.deepEqual([planMasterPo([current], [current], rejectedOnce(current)).protectedNumbers, planMasterPo([current], [current], rejectedOnce(current)).same], [[], 1])
})

test('PO yang pernah dihapus tidak ditambahkan kecuali diminta', () => {
  const closures = deletedOnce(stored(orderA))
  const file = { ...orderA, number: 'PO.1/CNTG/FLEXO/2026', deadline: '' }
  assert.deepEqual(planMasterPo([], [file, orderB], closures).deleted, [{ key: 'cantiga:PO.1/CNTG/FLEXO/2026', number: orderA.number }])
  assert.deepEqual(
    applyMasterPoPlan([], [file, orderB], new Set(), closures, false).map(order => order.number),
    [orderB.number],
  )
  const [again, other] = applyMasterPoPlan([], [file, orderB], new Set(), closures, true)
  assert.deepEqual([again?.number, again?.deadline, again?.no, other?.number, other?.no], [orderA.number, orderA.deadline, 1, orderB.number, 2])
})

test('PO yang di-reject lalu dihapus memakai data terbitan terakhirnya, bukan data file', () => {
  const last = stored({ ...orderA, qty: 90, issued: '2026-12-28' }, 'aplikasi')
  const [again] = applyMasterPoPlan([], [orderA], new Set(), deletedOnce(last, 1), true)
  assert.deepEqual([again?.qty, again?.issued, again?.origin], [90, '2026-12-28', 'aplikasi'])
})

test('kunci per PO: label tercetak dengan qty berbeda terkunci, deadline tidak', () => {
  const printed = { state: 'printed' as const, snapshot: snapshotA }
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, qty: 400 }, printed), { locked: 'Label kardus sudah dicetak: qty tidak bisa diubah.', notes: [] })
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, deadline: '2026-12-09' }, printed), { locked: null, notes: [] })
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, ean13: '8991001001001', code: 'MO', perBox: 90 }, printed).locked, 'Label kardus sudah dicetak: produk tidak bisa diubah.')
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, ean13: '8991001001001', code: 'MO', perBox: 15 }, printed).locked, 'Label kardus sudah dicetak: produk, isi kardus tidak bisa diubah.')
})

test('BN/ED tersimpan: catatan Perlu review hanya bila Ganti yang menimbulkannya', () => {
  const note = 'Tanggal produksi sudah diisi admin. Bila diganti, PO menjadi Perlu review sampai BN dan ED disimpan ulang.'
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, qty: 400 }, { state: 'prepared', snapshot: snapshotA }).notes, [note])
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, qty: 400 }, { state: 'prepared', snapshot: { ...snapshotA, qty: 300 } }).notes, [])
})

test('Ganti yang memunculkan masalah baru memberi catatan', () => {
  assert.deepEqual(conflictOutcome(derivedA, { ...derivedA, issues: ['Produk belum cocok dengan master'] }, undefined), { locked: null, notes: ['Bila diganti, PO menjadi Perlu review (Produk belum cocok dengan master).'] })
})

const merge: MergeView = {
  same: 3,
  missingColumns: [],
  deleted: ['PO.009/CNTG/FLEXO/2026'],
  conflicts: [
    {
      key: 'k1',
      number: 'PO.001/CNTG/FLEXO/2026',
      label: 'PO.001/CNTG/FLEXO/2026 · Probiomax 500 ml',
      changes: [{ label: 'Qty', before: '375', after: '400' }],
      locked: null,
      notes: ['Bila diganti, PO menjadi Perlu review (Produk belum cocok dengan master).'],
    },
    {
      key: 'k2',
      number: 'PO.002/CNTG/FLEXO/2026',
      label: 'PO.002/CNTG/FLEXO/2026 · Maxicure 500 ml',
      changes: [{ label: 'Qty', before: '75', after: '80' }],
      locked: 'Label kardus sudah dicetak: qty tidak bisa diubah.',
      notes: [],
    },
  ],
}
const review = {
  label: 'MASTER PO.xlsm',
  totals: { added: 1, changed: 0, removed: 0 },
  added: [{ key: 'cantiga:PO.003/CNTG/FLEXO/2026', label: 'PO.003/CNTG/FLEXO/2026 · Probiomax 500 ml', value: '375 pcs' }],
  problems: [],
  warnings: ['Kolom harga tidak dibaca dan tidak disimpan.'],
  merge,
}

test('konfirmasi: fakta, perbedaan, dan catatan PO yang diganti', () => {
  const result = mergeConfirmation(review, new Set(['k1']), false)
  assert.deepEqual(result.facts, [
    ['Sumber', 'MASTER PO.xlsm'],
    ['PO baru ditambahkan', '1'],
    ['Sama persis, dilewati', '3'],
    ['Berbeda: diganti / diabaikan', '1 / 1'],
    ['PO lain', 'Tetap dipakai, tidak dihapus'],
  ])
  assert.deepEqual(
    [result.diff.summary, result.diff.totals, result.diff.changed],
    ['1 baru, 1 berubah, 0 hilang', { added: 1, changed: 1, removed: 0 }, [{ key: 'k1', label: 'PO.001/CNTG/FLEXO/2026 · Probiomax 500 ml', before: 'Qty 375', after: 'Qty 400' }]],
  )
  assert.deepEqual(result.warnings, ['Kolom harga tidak dibaca dan tidak disimpan.', 'PO.001/CNTG/FLEXO/2026: Bila diganti, PO menjadi Perlu review (Produk belum cocok dengan master).'])
  assert.deepEqual(result.problems, [])
})

test('konfirmasi menghitung PO yang pernah dihapus hanya bila dipilih', () => {
  const empty = { ...review, totals: { added: 0, changed: 0, removed: 0 }, added: [] }
  const result = mergeConfirmation(empty, new Set(), true)
  assert.deepEqual([result.facts[1], result.diff.totals.added, result.diff.added.map(row => row.label), result.problems], [['PO baru ditambahkan', '1'], 1, ['PO.009/CNTG/FLEXO/2026'], []])
  assert.deepEqual(mergeConfirmation(review, new Set(), false).facts[1], ['PO baru ditambahkan', '1'])
})

test('konfirmasi tanpa PO baru dan tanpa Ganti memunculkan masalah', () => {
  assert.deepEqual(mergeConfirmation({ ...review, totals: { added: 0, changed: 0, removed: 0 }, added: [] }, new Set(), false).problems, ['Tidak ada PO baru atau perubahan yang dipilih.'])
})

test('PO terkunci tidak terhitung Ganti walau ada di pilihan', () => {
  assert.deepEqual(mergeConfirmation(review, new Set(['k2']), false).facts[3], ['Berbeda: diganti / diabaikan', '0 / 2'])
})

test('audit gabung menghitung semua PO yang diganti tetapi hanya mencatat 500 nomor pertama', () => {
  const many = Array.from({ length: AUDIT_LISTED_NUMBERS + 1 }, (_, index) => ({ ...orderA, no: index + 1, number: `PO.${String(index + 1).padStart(4, '0')}/CNTG/FLEXO/2026` }))
  const plan = planMasterPo(
    many.map(order => stored(order)),
    [...many.map(order => ({ ...order, qty: order.qty + 1 })), { ...orderA, no: 9999, number: 'PO.9999/CNTG/FLEXO/2026' }],
    NONE,
  )
  const audit = mergeAudit(plan, new Set(plan.conflicts.slice(1).map(conflict => conflict.key)), false)
  assert.deepEqual([audit.added, audit.same, audit.replaced, audit.ignored], [1, 0, AUDIT_LISTED_NUMBERS, 1])
  assert.equal(audit.replacedNumbers.length, AUDIT_LISTED_NUMBERS)
  assert.equal(audit.replacedNumbers[0], 'PO.0002/CNTG/FLEXO/2026')
  const all = mergeAudit(plan, new Set(plan.conflicts.map(conflict => conflict.key)), false)
  assert.deepEqual([all.replaced, all.replacedNumbers.length], [AUDIT_LISTED_NUMBERS + 1, AUDIT_LISTED_NUMBERS])
})

test('audit gabung mencatat PO yang pernah dihapus hanya bila ditambahkan lagi', () => {
  const plan = planMasterPo([], [orderA, orderB], deletedOnce(stored(orderA)))
  assert.deepEqual([mergeAudit(plan, new Set(), false).added, mergeAudit(plan, new Set(), false).readdedNumbers], [1, []])
  assert.deepEqual([mergeAudit(plan, new Set(), true).added, mergeAudit(plan, new Set(), true).readdedNumbers], [2, [orderA.number]])
})
