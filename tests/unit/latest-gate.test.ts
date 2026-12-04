import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLatestGate } from '@/lib/latest-gate'

test('jawaban permintaan lama diabaikan bila sudah ada permintaan yang lebih baru', () => {
  const gate = createLatestGate()
  const first = gate.begin()
  const second = gate.begin()
  assert.equal(first(), false)
  assert.equal(second(), true)
})

test('membatalkan gerbang membuat jawaban yang masih ditunggu diabaikan', () => {
  const gate = createLatestGate()
  const pending = gate.begin()
  gate.cancel()
  assert.equal(pending(), false)
  assert.equal(gate.begin()(), true)
})
