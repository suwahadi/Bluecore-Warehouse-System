import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkSummary, deliveredMessage, printedMessage, SHIPMENT_STATUS_LABEL, type ShipmentCartonState, type ShipmentDetail } from '@/domain/shipping/shipment'

const detail = (states: ShipmentCartonState[]): ShipmentDetail => ({
  id: 's1',
  number: 'SJ/CNTG/11-2026/001',
  batch: null,
  status: 'siap_jalan',
  version: 1,
  files: [],
  pos: [
    {
      number: 'PO.002/CNTG/FLEXO/2026',
      product: 'Probiomax',
      variant: '500 ml',
      total: 25,
      cartons: states.map((state, i) => ({ id: `c${i + 1}`, index: i + 1, code: `CNTG-26-0002-${String(i + 1).padStart(3, '0')}`, state })),
    },
  ],
})

test('ringkasan centang menghitung kardus dicetak dan menyebut yang tidak dicentang', () => {
  const all = detail(Array.from({ length: 25 }, () => 'dicetak'))
  const checked = new Set(all.pos[0]!.cartons.slice(0, 23).map(carton => carton.id))
  assert.deepEqual(checkSummary(all, checked), { checked: 23, total: 25, missing: ['Kardus 24/25', 'Kardus 25/25'] })
})

test('kardus tidak_ikut dan diterima tidak dihitung di layar validasi', () => {
  const mixed = detail(['dicetak', 'tidak_ikut', 'dicetak'])
  assert.deepEqual(checkSummary(mixed, new Set(['c1'])), { checked: 1, total: 2, missing: ['Kardus 3/25'] })
})

test('pesan cetak dan validasi', () => {
  assert.equal(printedMessage('SJ/CNTG/11-2026/001', 2), 'Surat jalan SJ/CNTG/11-2026/001 siap dicetak: 2 PO, 2 lembar (Asli – Penerima, Arsip – Pengirim).')
  assert.equal(deliveredMessage(23, 0), '23 kardus tercatat Terkirim.')
  assert.equal(deliveredMessage(23, 2), '23 kardus tercatat Terkirim. 2 kardus kembali Selesai packing.')
  assert.deepEqual(SHIPMENT_STATUS_LABEL, { siap_jalan: 'Siap jalan', terkirim: 'Terkirim', batal: 'Dibatalkan' })
})
