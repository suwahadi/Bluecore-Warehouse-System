import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplicateIndex, isDeadlock } from '@/server/db-errors'

test('galat kunci ganda MySQL memberi nama indeks yang bentrok', () => {
  const error = new Error('insert failed', { cause: { code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry 'CNTG-26-0002-003' for key 'cartons.cartons_code_unique'" } })
  assert.equal(duplicateIndex(error), 'cartons_code_unique')
  assert.equal(isDeadlock(error), false)
})

test('deadlock MySQL dikenali di dalam galat pembungkus', () => {
  assert.equal(isDeadlock(new Error('insert failed', { cause: { code: 'ER_LOCK_DEADLOCK', errno: 1213 } })), true)
  assert.equal(isDeadlock(new Error('lain')), false)
  assert.equal(duplicateIndex(new Error('lain')), null)
})
