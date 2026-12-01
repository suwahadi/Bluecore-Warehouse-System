import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LEGEND_TERMS } from '@/components/workspace/legend-terms'

test('legenda v5: QA label, Siap kirim, dan Done diganti Selesai packing dan Terkirim', () => {
  assert.deepEqual(LEGEND_TERMS.map(item => item.term), ['Kardus', 'Label kardus', 'Pcs', 'BN/ED', 'Selesai packing', 'Terkirim'])
  assert.equal(LEGEND_TERMS[0]?.tip, '1 box = 1 kardus. Satu kardus = sepasang stiker: PRODUKSI dan FULFILLMENT.')
})
