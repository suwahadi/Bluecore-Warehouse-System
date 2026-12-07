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

test('penanda waktu yang terlalu banyak, terlalu panjang, atau negatif tidak menggagalkan tutup kardus', () => {
  const pieces = Array.from({ length: 600 }, (_, index) => ({ at: 1000 + index * 10, text: `Pcs ${index + 1} dari 600` }))
  const markers = [{ at: -250, text: `Barang salah: ${'Q'.repeat(300)}` }, ...pieces]
  const parsed = closeCartonBody.safeParse({ ...closeRequest(save), markers })
  assert.ok(parsed.success, parsed.error?.message)
  const kept = parsed.data.markers ?? []
  assert.equal(kept.length, 500)
  assert.deepEqual(kept[0], { at: 0, text: `Barang salah: ${'Q'.repeat(146)}` })
  assert.deepEqual(kept.slice(1, 250), pieces.slice(0, 249))
  assert.deepEqual(kept.slice(250), pieces.slice(350))
  assert.deepEqual(closeCartonBody.parse({ ...closeRequest(save), markers: [{ at: 12.7, text: 'Berat kardus 12,7 kg' }] }).markers, [{ at: 13, text: 'Berat kardus 12,7 kg' }])
})
