import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeRequest, type PendingSave } from '@/app/packing/close-request'
import { closeCartonBody } from '@/server/api-schemas'

const save: PendingSave = {
  cartonId: 'k1',
  openId: 'o1',
  blob: new Blob(['x']),
  recording: { id: 'r1', path: 'CNTG/r1.webm', bytes: 2048, durationMs: 90_000, sha256: 'b'.repeat(64), startedAt: '2026-11-18T03:00:00.000Z', endedAt: '2026-11-18T03:01:30.000Z', audio: false, device: { id: 'd1', name: 'PC' } },
  sidecar: {},
  scanned: 15,
  weightGrams: 12550,
  labelText: 'L',
  weightConfirmation: null,
  wrongScans: 2,
  typedInputs: 1,
  markers: [{ at: 1200, text: 'Scan produk' }],
}

test('permintaan tutup kardus membawa jumlah scan salah dan ketik manual tanpa video', () => {
  assert.deepEqual(Object.keys(closeRequest(save)).sort(), ['labelText', 'markers', 'openId', 'recording', 'scanned', 'typedInputs', 'weightConfirmation', 'weightGrams', 'wrongScans'])
  assert.ok(closeCartonBody.safeParse(closeRequest(save)).success)
})

test('permintaan tutup kardus membawa penanda waktu', () => {
  assert.deepEqual(closeRequest(save).markers, [{ at: 1200, text: 'Scan produk' }])
  assert.deepEqual(closeCartonBody.parse(closeRequest(save)).markers, [{ at: 1200, text: 'Scan produk' }])
})
