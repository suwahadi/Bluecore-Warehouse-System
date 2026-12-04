import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchLabel, NO_BATCH_LABEL, shipmentNumber, shipmentPeriod } from '@/domain/shipping/numbering'

test('nomor surat jalan SJ/KODE/MM-YYYY/NNN dengan isian nol', () => {
  assert.equal(shipmentNumber('CNTG', '2026-12', 1), 'SJ/CNTG/12-2026/001')
  assert.equal(shipmentNumber('CNTG', '2026-11', 42), 'SJ/CNTG/11-2026/042')
  assert.equal(shipmentNumber('CNTG', '2026-11', 1000), 'SJ/CNTG/11-2026/1000')
})

test('bulan nomor mengikuti Jakarta di pergantian bulan', () => {
  assert.equal(shipmentPeriod(new Date('2026-11-30T16:59:59.000Z')), '2026-11')
  assert.equal(shipmentPeriod(new Date('2026-11-30T17:00:00.000Z')), '2026-12')
})

test('batch adalah urutan tanggal terbit berbeda milik produsen, PO tanpa tanggal tanpa batch', () => {
  const issued = ['2026-12-05', '2026-11-17', '2026-11-17', '']
  assert.equal(batchLabel('2026-11-17', issued), 'Batch 1 · 17 Nov 2026')
  assert.equal(batchLabel('2026-12-05', issued), 'Batch 2 · 5 Des 2026')
  assert.equal(batchLabel('', issued), null)
  assert.equal(NO_BATCH_LABEL, 'Tanpa tanggal terbit')
})
