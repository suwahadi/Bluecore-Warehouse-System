import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatDiffGrams,
  formatKg,
  formatKgShort,
  labelWeightOf,
  MANUAL_WEIGHT_HINT,
  manualConfirmMessage,
  WEIGHT_TOLERANCE_GRAMS,
  weightCheck,
  weightMismatchMessage,
} from '@/domain/packing/weight'

test('cek berat: selisih tepat 200 g sesuai, 201 g menyimpang, label kosong manual', () => {
  assert.equal(WEIGHT_TOLERANCE_GRAMS, 200)
  assert.deepEqual(weightCheck(12750, 12550), { check: 'sesuai', diffGrams: 200 })
  assert.deepEqual(weightCheck(12350, 12550), { check: 'sesuai', diffGrams: -200 })
  assert.deepEqual(weightCheck(12751, 12550), { check: 'menyimpang', diffGrams: 201 })
  assert.deepEqual(weightCheck(12349, 12550), { check: 'menyimpang', diffGrams: -201 })
  assert.deepEqual(weightCheck(8400, null), { check: 'manual', diffGrams: null })
})

test('berat label hanya untuk kardus penuh yang beratnya ada', () => {
  assert.equal(labelWeightOf(15, 15, 12550), 12550)
  assert.equal(labelWeightOf(10, 15, 12550), null)
  assert.equal(labelWeightOf(15, 15, null), null)
  assert.equal(labelWeightOf(15, null, 12550), null)
})

test('format kg dan selisih gram', () => {
  assert.deepEqual([formatKg(12550), formatKg(12500), formatKgShort(12500), formatKgShort(12550), formatKgShort(8400)], ['12,55 kg', '12,50 kg', '12,5 kg', '12,55 kg', '8,4 kg'])
  assert.deepEqual([formatDiffGrams(350), formatDiffGrams(-1250)], ['+350 g', '−1.250 g'])
})

test('pesan konfirmasi berat sama dengan prototipe', () => {
  assert.equal(weightMismatchMessage(350), 'BERAT TIDAK SESUAI (selisih +350 g). Tampilkan isi kardus ke kamera dengan jelas, lalu tekan Enter.')
  assert.equal(manualConfirmMessage(12550), 'Berat 12.550 gram. Pastikan angka timbangan dan isi kardus terlihat di kamera dan berat sudah ditulis di label, lalu tekan Enter sekali lagi.')
  assert.equal(MANUAL_WEIGHT_HINT, 'Tampilkan angka timbangan dan isi kardus ke kamera dengan jelas, tulis beratnya di label, lalu ketik berat dan tekan Enter.')
})
