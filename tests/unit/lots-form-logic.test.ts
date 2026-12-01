import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initialBatch, toLotInputs } from '@/app/po/lots-form-logic'
import type { Lot } from '@/domain/po/lots'

test('formulir BN satu tanggal untuk semua kardus', () => {
  assert.deepEqual(initialBatch(null, 25), { producedOn: '', seq: 1, from: 1, to: 25 })
  const saved: Lot = { id: 'B1', producedOn: '2026-11-17', seq: 2, bn: 'PX/2/261117-02', ed: '2028-11-17', from: 1, to: 25, by: 'Admin', at: '2026-11-27T03:00:00.000Z' }
  assert.deepEqual(initialBatch([saved], 25), { producedOn: '2026-11-17', seq: 2, from: 1, to: 25 })
  assert.deepEqual(toLotInputs({ producedOn: '2026-11-17', seq: 2, from: 1, to: 25 }), [{ producedOn: '2026-11-17', seq: 2, from: 1 }])
})
