import { test } from 'node:test'
import assert from 'node:assert/strict'
import { packingNote } from '@/app/po/packing-note'

const time = (iso: string) => `T${iso.slice(11, 16)}`
const base = { by: 'Staf Satu', done: true, weightGrams: 12900, at: '2026-12-02T07:05:00.000Z', weightCheck: 'sesuai' as const, labelGrams: 12550, diffGrams: 350, confirmedAt: null }

test('kolom Packing: berat kg dan waktu, penanda menyimpang dan manual', () => {
  assert.deepEqual(packingNote(base, time), { line: '12,9 kg · T07:05', warn: null, manual: null })
  assert.deepEqual(packingNote({ ...base, weightCheck: 'menyimpang', confirmedAt: '2026-12-02T07:04:00.000Z' }, time).warn, { text: 'Berat menyimpang +350 g', title: 'Berat label 12,55 kg · dikonfirmasi T07:04' })
  assert.deepEqual(packingNote({ ...base, weightCheck: 'manual', labelGrams: null, diffGrams: null, confirmedAt: '2026-12-02T07:04:00.000Z' }, time).manual, { title: 'Dikonfirmasi T07:04' })
  assert.equal(packingNote({ ...base, weightGrams: null }, time).line, ' · T07:05')
})
