import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LEGEND_TERMS } from '@/components/workspace/legend-terms'

test('legenda v5: QA label, Siap kirim, dan Done diganti Selesai packing dan Terkirim', () => {
  assert.deepEqual(LEGEND_TERMS.map(item => item.term), ['Kardus', 'Label kardus', 'Pcs', 'BN/ED', 'Selesai packing', 'Terkirim'])
  assert.equal(LEGEND_TERMS[0]?.tip, '1 box = 1 kardus. Satu kardus = sepasang stiker: PRODUKSI dan FULFILLMENT.')
})

test('legenda Label kardus memuat aturan BERAT KARDUS dengan batas 200 g', () => {
  const tip = LEGEND_TERMS.find(item => item.term === 'Label kardus')?.tip ?? ''
  assert.ok(
    tip.endsWith(
      '\nBERAT KARDUS: kardus penuh memakai berat dari 03B. Bila hasil timbang berselisih lebih dari 200 g, tunjukkan isi kardus ke kamera lalu tekan Enter sekali lagi. Bila berat data kosong atau kardus tidak penuh, sel berat dikosongkan: tunjukkan angka timbangan dan isi kardus ke kamera, tulis beratnya di label, ketik berat, lalu Enter sekali lagi.',
    ),
  )
})
