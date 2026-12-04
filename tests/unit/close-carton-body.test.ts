import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeCartonBody } from '@/server/api-schemas'

const BODY = {
  openId: 'o1',
  scanned: 15,
  weightGrams: 12550,
  labelText: 'L',
  weightConfirmation: null,
  recording: { id: 'r1', path: 'CNTG/r1.webm', bytes: 2048, durationMs: 90_000, sha256: 'b'.repeat(64), startedAt: '2026-11-18T03:00:00.000Z', endedAt: '2026-11-18T03:01:30.000Z', audio: false, device: { id: 'd1', name: 'PC' } },
}

test('tutup kardus menerima jumlah scan salah dan ketik manual, dan payload kios lama tanpa keduanya', () => {
  assert.ok(closeCartonBody.safeParse(BODY).success)
  assert.equal(closeCartonBody.parse({ ...BODY, wrongScans: 2, typedInputs: 0 }).wrongScans, 2)
  for (const bad of [{ wrongScans: -1 }, { typedInputs: 10_001 }, { wrongScans: 1.5 }]) assert.equal(closeCartonBody.safeParse({ ...BODY, ...bad }).success, false)
})
