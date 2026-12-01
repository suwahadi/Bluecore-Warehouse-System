import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digitsOnly } from '@/app/po/po-form-logic'

test('isian angka di formulir PO hanya menerima angka', () => {
  assert.equal(digitsOnly('2a1-'), '21')
})
