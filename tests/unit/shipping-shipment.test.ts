import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deliveredMessage, printedMessage, SHIPMENT_STATUS_LABEL } from '@/domain/shipping/shipment'

test('pesan cetak dan validasi', () => {
  assert.equal(printedMessage('SJ/CNTG/11-2026/001', 2), 'Surat jalan SJ/CNTG/11-2026/001 siap dicetak: 2 PO, 2 lembar (Asli – Penerima, Arsip – Pengirim).')
  assert.equal(deliveredMessage(23, 0), '23 kardus tercatat Terkirim.')
  assert.equal(deliveredMessage(23, 2), '23 kardus tercatat Terkirim. 2 kardus kembali Selesai packing.')
  assert.deepEqual(SHIPMENT_STATUS_LABEL, { siap_jalan: 'Siap jalan', terkirim: 'Terkirim', batal: 'Dibatalkan' })
})
