import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cartonStatusLabel, internalStatus, isLate, poChanges, SHOWN_STATUSES, shownStatus, statusTone, type JobSnapshot } from '@/domain/po/status'

test('status tampil: Terlambat menimpa Baru dan Siap packing, tidak menimpa Perlu review', () => {
  const base = { hasJob: false, problems: 0, changed: false, total: 25, shipped: 0, done: 0, packing: 0, picked: 0, printed: 0, batchPrinted: false, onShipment: 0 }
  assert.equal(internalStatus({ ...base, problems: 1 }), 'Perlu review')
  assert.equal(internalStatus({ ...base, hasJob: true, problems: 1 }), 'Baru')
  assert.equal(internalStatus({ ...base, hasJob: true, changed: true }), 'Perlu review')
  assert.equal(internalStatus({ ...base, hasJob: true, printed: 3 }), 'Siap picking')
  assert.equal(internalStatus({ ...base, hasJob: true, printed: 25, done: 25 }), 'Siap kirim')
  assert.equal(shownStatus('Siap picking', '2026-12-01', '2026-11-27'), 'Siap packing')
  assert.equal(shownStatus('Baru', '2026-11-26', '2026-11-27'), 'Terlambat')
  assert.equal(shownStatus('Baru', '2026-11-27', '2026-11-27'), 'Baru')
  assert.equal(shownStatus('Perlu review', '2026-11-26', '2026-11-27'), 'Perlu review')
  assert.equal(isLate('2026-11-26', 'Perlu review', '2026-11-27'), true)
  assert.equal(isLate('2026-11-26', 'Siap kirim', '2026-11-27'), true)
  assert.equal(isLate('2026-11-26', 'Selesai', '2026-11-27'), false)
  assert.equal(statusTone('Terlambat'), 'attention')
  assert.equal(statusTone('Selesai packing'), 'done')
  assert.equal(statusTone('Proses packing'), 'ready')
})

test('perubahan PO terhadap salinan beku memakai kata prototipe', () => {
  const snapshot: JobSnapshot = { number: 'PO.001', product: 'Probiomax', variant: '500 ml', ean13: '8991002050020', code: 'PX', qty: 375, issued: '2026-11-17', perBox: 15, box: 'Kardus L' }
  assert.deepEqual(poChanges(snapshot, { ...snapshot, qty: 400, perBox: 24 }), ['qty 375 menjadi 400', 'isi 15 per Kardus L menjadi 24 per Kardus L'])
  assert.deepEqual(poChanges(snapshot, { ...snapshot, variant: '100 ml' }), ['produk'])
  assert.deepEqual(poChanges(snapshot, { ...snapshot, issued: '2027-01-02' }), ['tahun terbit'])
  assert.deepEqual(poChanges(snapshot, { ...snapshot, issued: '2026-12-01' }), [])
})

test('label batch dicetak tanpa label kardus: Berjalan, tampil Sedang diproduksi', () => {
  const base = { hasJob: true, problems: 0, changed: false, total: 25, shipped: 0, done: 0, packing: 0, picked: 0, printed: 0, onShipment: 0 }
  assert.equal(internalStatus({ ...base, batchPrinted: true }), 'Berjalan')
  assert.equal(internalStatus({ ...base, batchPrinted: false }), 'Baru')
  assert.equal(internalStatus({ ...base, batchPrinted: true, printed: 3 }), 'Siap picking')
  assert.equal(shownStatus('Berjalan', '2026-12-31', '2026-12-01'), 'Sedang diproduksi')
  assert.equal(shownStatus('Siap picking', '2026-12-31', '2026-12-01'), 'Siap packing')
  assert.equal(shownStatus('Packing', '2026-12-31', '2026-12-01'), 'Proses packing')
  assert.equal(shownStatus('Siap kirim', '2026-12-31', '2026-12-01'), 'Selesai packing')
  assert.equal(shownStatus('Selesai', '2026-11-01', '2026-12-01'), 'Terkirim')
})

test('Terlambat kini juga menimpa Selesai packing, tetapi tidak Terkirim dan Perlu review', () => {
  assert.equal(shownStatus('Siap kirim', '2026-11-30', '2026-12-01'), 'Terlambat')
  assert.equal(shownStatus('Perlu review', '2026-11-30', '2026-12-01'), 'Perlu review')
  assert.equal(statusTone('Selesai packing'), 'done')
  assert.equal(statusTone('Sedang diproduksi'), 'ready')
})

test('Siap jalan: semua kardus dipacking, belum semua Terkirim, setiap kardus Terkirim atau di surat jalan aktif', () => {
  const base = { hasJob: true, problems: 0, changed: false, total: 5, shipped: 0, done: 5, packing: 0, picked: 0, printed: 5, batchPrinted: true, onShipment: 0 }
  assert.equal(internalStatus({ ...base, onShipment: 5 }), 'Siap jalan')
  assert.equal(internalStatus({ ...base, shipped: 2, onShipment: 3 }), 'Siap jalan')
  assert.equal(internalStatus({ ...base, shipped: 2, onShipment: 2 }), 'Siap kirim')
  assert.equal(internalStatus({ ...base, shipped: 5, onShipment: 0 }), 'Selesai')
  assert.equal(internalStatus({ ...base, done: 4, packing: 1, onShipment: 4 }), 'Packing')
  assert.equal(shownStatus('Siap jalan', '2026-12-01', '2026-11-27'), 'Siap jalan')
  assert.equal(shownStatus('Siap jalan', '2026-11-26', '2026-11-27'), 'Terlambat')
  assert.equal(statusTone('Siap jalan'), 'done')
  assert.deepEqual([...SHOWN_STATUSES], ['Baru', 'Sedang diproduksi', 'Siap packing', 'Proses packing', 'Selesai packing', 'Siap jalan', 'Terkirim', 'Terlambat', 'Perlu review'])
})

test('label kardus Siap jalan diturunkan dari selesai yang punya surat jalan', () => {
  assert.equal(cartonStatusLabel('selesai', 's1'), 'Siap jalan')
  assert.equal(cartonStatusLabel('selesai', null), 'Selesai packing')
  assert.equal(cartonStatusLabel('terkirim', 's1'), 'Terkirim')
  assert.equal(cartonStatusLabel('packing', null), 'Dipacking')
})
