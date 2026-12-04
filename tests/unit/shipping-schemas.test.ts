import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shipmentPrintBody } from '@/server/api-schemas'

const PO_ID = '01a23b45-14c3-714a-9298-09f998594980'

test('catatan cetak dengan baris baru dari kolom multibaris menjadi satu baris', () => {
  const body = shipmentPrintBody.parse({ poIds: [PO_ID], note: 'Kardus 2 penyok\r\n  diganti besok\nsopir Budi' })
  assert.equal(body.note, 'Kardus 2 penyok diganti besok sopir Budi')
})

test('catatan cetak tetap menolak karakter kontrol selain baris baru', () => {
  assert.equal(shipmentPrintBody.safeParse({ poIds: [PO_ID], note: 'uji\u0007bel' }).success, false)
  assert.equal(shipmentPrintBody.parse({ poIds: [PO_ID], note: null }).note, null)
})
