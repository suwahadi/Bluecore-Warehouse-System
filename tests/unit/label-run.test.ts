import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chooseLabelRun } from '@/domain/po/label-run'

const upTo = (last: number): number[] => Array.from({ length: last }, (_, index) => index + 1)

test('urutan batch: terbitan ke-1 mulai 1, terbitan berikutnya melanjutkan', () => {
  assert.deepEqual(chooseLabelRun({ issue: 1, lots: 1, usedBatches: [], usedSuffixes: [] }), { batch: 1, suffix: 1, shiftedFrom: null })
  assert.deepEqual(chooseLabelRun({ issue: 2, lots: 1, usedBatches: upTo(3), usedSuffixes: [1] }), { batch: 4, suffix: 2, shiftedFrom: null })
})

test('angka yang pernah dipakai dilewati dan dicatat', () => {
  assert.deepEqual(chooseLabelRun({ issue: 1, lots: 1, usedBatches: [1], usedSuffixes: [1] }), { batch: 2, suffix: 2, shiftedFrom: 1 })
  assert.deepEqual(chooseLabelRun({ issue: 1, lots: 2, usedBatches: [2], usedSuffixes: [] }), { batch: 3, suffix: 1, shiftedFrom: 1 })
})

test('batch 99 terpakai: memakai angka kosong terkecil, dan menolak bila habis', () => {
  assert.deepEqual(chooseLabelRun({ issue: 2, lots: 1, usedBatches: [1, 99], usedSuffixes: [1] }), { batch: 2, suffix: 2, shiftedFrom: 99 })
  assert.throws(() => chooseLabelRun({ issue: 2, lots: 1, usedBatches: upTo(99), usedSuffixes: [1] }), /99 urutan batch/)
  assert.throws(() => chooseLabelRun({ issue: 2, lots: 2, usedBatches: upTo(98), usedSuffixes: [1] }), /99 urutan batch/)
})
