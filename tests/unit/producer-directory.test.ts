import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountsLabel, historyChange, historyTime, manufacturerHint, nextManufacturerNo, producerCodeInput } from '@/domain/producer/directory'

test('nomor manufacturer usulan: tertinggi + 1, mulai 1, berhenti di 88', () => {
  assert.equal(nextManufacturerNo([]), 1)
  assert.equal(nextManufacturerNo([null, 2, 7, null]), 8)
  assert.equal(nextManufacturerNo([87]), 88)
  assert.equal(nextManufacturerNo([88]), null)
  assert.equal(nextManufacturerNo([3, 95]), null)
})

test('kode PO yang diketik menjadi huruf besar A–Z, paling banyak 4', () => {
  assert.equal(producerCodeInput('cn-tg9x'), 'CNTG')
  assert.equal(producerCodeInput('ab'), 'AB')
})

test('label akun aktif dan keterangan Kode Manufacturer', () => {
  assert.equal(accountsLabel(2, 5), '2 admin · 5 staf')
  const list = [{ m: 5, name: 'PT Lima' }]
  assert.equal(manufacturerHint('5', list), 'Di daftar Kode Manufacturer: PT Lima')
  assert.equal(manufacturerHint('6', list), 'Belum ada di daftar Kode Manufacturer.')
  assert.equal(manufacturerHint('', list), null)
  assert.equal(manufacturerHint('x', list), null)
})

test('teks Perubahan di Riwayat', () => {
  const base = { producerName: 'Cantiga', producerCode: 'CNTG', changedKeys: [], recipientName: null }
  assert.equal(historyChange({ ...base, action: 'producer.created' }), 'Tambah Cantiga (CNTG)')
  assert.equal(historyChange({ ...base, action: 'producer.updated', changedKeys: ['status', 'labelName', 'sessionsRevoked', 'name'] }), 'Ubah Cantiga: nama, nama label, status')
  assert.equal(historyChange({ ...base, action: 'producer.updated', changedKeys: ['code', 'manufacturerNo'] }), 'Ubah Cantiga: kode, nomor manufacturer')
  assert.equal(historyChange({ ...base, action: 'shipping.sender_updated' }), 'Ubah alamat/telp Cantiga')
  assert.equal(historyChange({ ...base, action: 'shipping.sender_updated', producerName: null }), 'Ubah alamat/telp —')
  assert.equal(historyChange({ ...base, action: 'shipping.recipient_updated', producerName: null, producerCode: null, recipientName: 'Flexofast' }), 'Ubah penerima surat jalan (Flexofast)')
})

test('waktu Riwayat dalam WIB', () => {
  assert.equal(historyTime('2026-12-04T07:05:00.000Z'), '04 Des 2026, 14.05')
})

test('Riwayat catatan lama: blok ID barcode terbaca, tanpa isian dikenal tidak berakhir titik dua', () => {
  const base = { producerName: 'Cantiga', producerCode: 'CNTG', recipientName: null, action: 'producer.updated' as const }
  assert.equal(historyChange({ ...base, changedKeys: ['barcodeBlock', 'sessionsRevoked'] }), 'Ubah Cantiga: blok ID barcode')
  assert.equal(historyChange({ ...base, changedKeys: ['sessionsRevoked'] }), 'Ubah Cantiga')
})
