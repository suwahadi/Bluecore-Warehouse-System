import { test } from 'node:test'
import assert from 'node:assert/strict'
import { namedEvidence } from '@/app/pengiriman/evidence-files'

const PDF = new TextEncoder().encode('%PDF-1.7\n')
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])

test('file bukti diberi nama baku dari nomor surat jalan sebelum diunggah, isi dan jenisnya tetap', async () => {
  const files = [new File([PDF], 'Pengiriman · Bluecore 2.pdf', { type: 'application/pdf' }), new File([PNG], 'IMG_2041.JPG', { type: 'image/jpeg' })]
  const named = await namedEvidence(files, 'SJ/CNTG/12-2026/005')
  assert.deepEqual(
    named.map(file => [file.name, file.type]),
    [
      ['SJ_CNTG_12-2026_005-1.pdf', 'application/pdf'],
      ['SJ_CNTG_12-2026_005-2.png', 'image/png'],
    ],
  )
  assert.deepEqual(new Uint8Array(await named[1]?.arrayBuffer() ?? new ArrayBuffer(0)), PNG)
})

test('satu file tanpa nomor urut, file yang jenisnya tidak dikenal tetap memakai nama aslinya', async () => {
  const [single] = await namedEvidence([new File([PDF], 'scan.pdf')], 'SJ/CNTG/12-2026/005')
  assert.equal(single?.name, 'SJ_CNTG_12-2026_005.pdf')
  const [unknown] = await namedEvidence([new File([new Uint8Array([0x47, 0x49, 0x46])], 'animasi.gif')], 'SJ/CNTG/12-2026/005')
  assert.equal(unknown?.name, 'animasi.gif')
})
