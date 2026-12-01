import { test } from 'node:test'
import assert from 'node:assert/strict'
import { batchNumber, expiryDate, shortDate, suggestSeq, validateLots } from '@/domain/po/lots'

test('BN, ED, dan tanggal pendek', () => {
  assert.equal(batchNumber('PX', 2, '2026-11-17', 1), 'PX/2/261117-01')
  assert.equal(expiryDate('2026-11-17'), '2028-11-17')
  assert.equal(expiryDate('2028-02-29'), '2030-02-28')
  assert.equal(shortDate('2028-11-17'), '17/11/28')
})

test('validasi batch memakai pesan prototipe', () => {
  const rules = { total: 25, today: '2026-11-27', code: 'PX', manufacturerNo: 2, printed: new Map<number, string>() }
  assert.deepEqual(validateLots([], rules), { problem: 'Isi minimal satu tanggal produksi.' })
  assert.deepEqual(validateLots([{ producedOn: '2026-11-17', seq: 1, from: 2 }], rules), { problem: 'Kardus batch 1 harus mulai dari 1 dan tidak lebih dari 25.' })
  assert.deepEqual(validateLots([{ producedOn: '17-11-2026', seq: 1, from: 1 }], rules), { problem: 'Isi tanggal produksi.' })
  assert.deepEqual(validateLots([{ producedOn: '2026-11-17', seq: 100, from: 1 }], rules), { problem: 'Kode batch tidak sah. Periksa kode produk, manufacturer, tanggal, dan urutan 01–99.' })
  assert.deepEqual(validateLots([{ producedOn: '2024-11-01', seq: 1, from: 1 }], rules), { problem: 'Tanggal produksi 2024-11-01 sudah lewat masa kedaluwarsa.' })
  assert.deepEqual(validateLots([{ producedOn: '2026-11-17', seq: 1, from: 1 }], { ...rules, manufacturerNo: null }), { problem: 'Kode manufacturer produsen belum ada.' })
  assert.deepEqual(validateLots([{ producedOn: '2026-11-18', seq: 1, from: 1 }], { ...rules, printed: new Map([[3, 'PX/2/261117-01']]) }), { problem: 'Label kardus 3 sudah dicetak dengan BN PX/2/261117-01. Batch-nya tidak bisa diubah.' })
  const ok = validateLots([{ producedOn: '2026-11-17', seq: 1, from: 1 }], rules)
  assert.deepEqual('lots' in ok && ok.lots.map(lot => [lot.id, lot.bn, lot.ed, lot.from, lot.to]), [['B1', 'PX/2/261117-01', '2028-11-17', 1, 25]])
  assert.deepEqual(validateLots([{ producedOn: '2026-11-17', seq: 1, from: 1 }, { producedOn: '2026-11-18', seq: 1, from: 13 }], rules), {
    problem: 'Satu PO satu BN. Isi satu tanggal produksi untuk semua kardus.',
  })
})

test('saran urutan: EAN sama di hari sama memakai urutan yang sama, kode sama naik satu, batch sebelumnya di formulir menambah satu', () => {
  const peers = [
    { ean13: '8991002050020', code: 'PX', producedOn: '2026-11-17', seq: 2 },
    { ean13: '8991002010024', code: 'PX', producedOn: '2026-11-17', seq: 3 },
  ]
  assert.equal(suggestSeq([], '2026-11-17', peers, { ean13: '8991002050020', code: 'PX' }), 2)
  assert.equal(suggestSeq([], '2026-11-17', peers, { ean13: '8991002100015', code: 'PX' }), 4)
  assert.equal(suggestSeq([{ producedOn: '2026-11-17', seq: 4, from: 1 }], '2026-11-17', peers, { ean13: '8991002100015', code: 'PX' }), 5)
  assert.equal(suggestSeq([], '2026-11-18', peers, { ean13: '8991002050020', code: 'PX' }), 1)
})
