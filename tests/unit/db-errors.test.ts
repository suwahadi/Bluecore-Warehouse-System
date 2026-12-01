import { test } from 'node:test'
import assert from 'node:assert/strict'
import { duplicateIndex, duplicateValue } from '@/server/db-errors'

test('galat kunci ganda MySQL memberi nama indeks dan nilai yang bentrok', () => {
  const error = new Error('insert failed', { cause: { code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry 'CNTG-26-0002-003' for key 'cartons.cartons_code_unique'" } })
  assert.equal(duplicateIndex(error), 'cartons_code_unique')
  assert.equal(duplicateValue(error), 'CNTG-26-0002-003')
  assert.equal(duplicateValue(new Error('lain')), null)
})
