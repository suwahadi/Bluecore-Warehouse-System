import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADMIN_STATION, lockHeld, stationLabel } from '@/domain/packing/lock'
import { pickNextCarton, retargetProblem, type CartonStatusKey } from '@/domain/packing/next-carton'
import { heldTotal, holdProblem, packingNotes } from '@/domain/packing/notes'
import { legacyRecordingPath, recordingPath, recordingProblem, recordingSidecar, type RecordingData } from '@/domain/packing/recording'
import { formatGrams, parseWeightGrams } from '@/domain/packing/weight'

test('berat diketik dalam gram bulat 50–60000, titik dan spasi ribuan boleh', () => {
  assert.deepEqual(['12550', '12.550', '12 550', '50', '60000', '49', '60001', '12,55', 'abc', '1'].map(parseWeightGrams), [12550, 12550, 12550, 50, 60000, null, null, null, null, null])
  assert.equal(formatGrams(12550), '12.550 gram')
})

test('Hold: qty dan alasan wajib', () => {
  assert.equal(holdProblem(0, 'botol penyok', 375), 'Isi qty Hold, minimal 1 pcs.')
  assert.equal(holdProblem(2, 'ab', 375), 'Isi alasan Hold.')
  assert.equal(holdProblem(2, 'botol penyok', 375), null)
})

type Row = { id: string; index: number; status: CartonStatusKey; packingBy: string | null; qty: number; perBox: number; printed: boolean }
const row = (index: number, status: CartonStatusKey, extra: Partial<Row> = {}): Row => ({ id: `c${index}`, index, status, packingBy: null, qty: 15, perBox: 15, printed: true, ...extra })

test('kardus berikutnya: milik akun ini dulu, lalu isi penuh, kardus terakhir paling akhir', () => {
  assert.deepEqual(pickNextCarton([row(3, 'siap', { qty: 5 }), row(1, 'selesai'), row(2, 'siap')], 'u1'), { id: 'c2' })
  assert.deepEqual(pickNextCarton([row(3, 'packing', { qty: 5, packingBy: 'u1' }), row(1, 'selesai'), row(2, 'siap')], 'u1'), { id: 'c3' })
  assert.deepEqual(pickNextCarton([row(1, 'selesai'), row(2, 'packing', { packingBy: 'u2' }), row(3, 'siap', { qty: 5 })], 'u1'), { id: 'c3' })
  assert.deepEqual(pickNextCarton([row(1, 'siap', { printed: false }), row(2, 'siap')], 'u1'), { id: 'c2' })
})

test('tidak ada kardus berikutnya: selesai semua, dikerjakan orang lain, atau belum dicetak', () => {
  assert.deepEqual(pickNextCarton([row(1, 'selesai'), row(2, 'terkirim')], 'u1'), { problem: 'done' })
  assert.deepEqual(pickNextCarton([row(1, 'selesai'), row(2, 'packing', { packingBy: 'u2' }), row(3, 'siap', { printed: false })], 'u1'), { problem: 'busy' })
  assert.deepEqual(pickNextCarton([row(1, 'selesai'), row(2, 'siap', { printed: false })], 'u1'), { problem: 'unprinted' })
})

test('pindah kardus fisik saat menutup mengikuti pesan prototipe', () => {
  const cartons = [row(1, 'packing', { packingBy: 'u1' }), row(2, 'siap'), row(3, 'selesai'), row(4, 'siap', { qty: 5 })]
  assert.equal(retargetProblem(cartons, 1, 2, 15), null)
  assert.equal(retargetProblem(cartons, 1, 3, 15), 'Kardus ini sudah selesai dipacking atau sedang dikerjakan. Ambil stiker kardus lain.')
  assert.equal(retargetProblem(cartons, 1, 4, 15), 'Kardus ini (isi 5 pcs) dikerjakan terakhir. Pakai stiker kardus isi penuh.')
  const last = [row(1, 'selesai'), row(2, 'packing', { packingBy: 'u1', qty: 5 }), row(3, 'siap')]
  assert.equal(retargetProblem(last, 2, 3, 5), 'Kardus ini isi penuh (15 pcs), sedangkan isi kardus yang ditutup 5 pcs. Pakai stiker kardus terakhir (isi 5 pcs).')
  const partial = [row(1, 'selesai'), row(2, 'packing', { packingBy: 'u1' }), row(3, 'siap', { qty: 5 })]
  assert.equal(retargetProblem(partial, 2, 3, 15), 'Isi kardus ini 5 pcs, berbeda dengan isi yang discan (15 pcs). Pakai stiker kardus lain.')
  assert.equal(retargetProblem(partial, 2, 2, 15), null)
})

test('kunci habis tepat 20 menit setelah tanda hidup terakhir', () => {
  const seen = new Date('2026-11-30T03:00:00Z')
  assert.equal(lockHeld(seen, new Date('2026-11-30T03:19:59Z')), true)
  assert.equal(lockHeld(seen, new Date('2026-11-30T03:20:00Z')), false)
  assert.deepEqual([stationLabel('ST-01'), stationLabel(ADMIN_STATION)], ['STASIUN 01', 'STASIUN ADMIN'])
})

test('catatan Hold dan kurang berurutan seperti prototipe', () => {
  const input = {
    holds: [{ bn: 'PX/2/261125-01', qty: 1, reason: 'botol penyok', by: 'Staf Dua' }],
    lacks: [{ index: 3, qty: 15, scanned: 12, by: 'Staf Satu' }],
  }
  assert.deepEqual(packingNotes(input), [
    'Hold barang 1 pcs BN PX/2/261125-01: botol penyok. Dilaporkan Staf Dua',
    'Kardus 3: isi 15, discan 12 (kurang 3), dilaporkan Staf Satu',
  ])
  assert.equal(heldTotal(input), 1)
  assert.deepEqual(packingNotes({ holds: [], lacks: [] }), [])
})

const RECORDING_ID = '01a22b77-94f0-762a-bcb7-0a360bce74a1'
const PO002 = { code: 'CNTG-26-0002-001', number: 'PO.002/CNTG/FLEXO/2026', index: 1, ean13: '8991002050020' }
const PO100 = { code: 'CNTG-26-0100-002', number: 'PO.00100/CNTG/FLEXO/2026', index: 2, ean13: '8992009010031' }

test('nama video NO_PO-NO_KARDUS-NO_PRODUK di folder tanggal Asia/Jakarta', () => {
  const started = new Date('2026-12-10T17:30:00Z')
  assert.equal(recordingPath(PO100, started, 'mp4'), '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031.mp4')
  assert.equal(recordingPath(PO100, started, 'mp4', 2), '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031-2.mp4')
  assert.equal(recordingPath({ ...PO100, index: 12 }, started, 'webm'), '2026-12-11/PO.00100_CNTG_FLEXO_2026-012-8992009010031.webm')
  assert.equal(recordingPath({ number: 'PO 7\\A:B*C', index: 1, ean13: '' }, started, 'mp4'), '2026-12-11/PO_7_A_B_C-001.mp4')
  assert.equal(legacyRecordingPath('CNTG-26-0002-001', RECORDING_ID, new Date('2026-11-30T17:30:00Z')), `2026-12-01/Packing_CNTG-26-0002-001_${RECORDING_ID}.webm`)
})

test('data rekaman diperiksa, dan sidecar memuat data kardus', () => {
  const id = RECORDING_ID
  const path = recordingPath(PO002, new Date('2026-11-30T17:30:00Z'), 'webm')
  const data: RecordingData = { id, path, bytes: 1024, durationMs: 60000, sha256: 'a'.repeat(64), startedAt: '2026-11-30T17:30:00.000Z', endedAt: '2026-11-30T17:31:00.000Z', audio: true, device: { id: 'pc-1', name: 'PC Packing Depan' } }
  assert.equal(recordingProblem(data, PO002), null)
  assert.equal(recordingProblem(data, { ...PO002, index: 2 }), 'Rekaman belum tersimpan.')
  assert.equal(recordingProblem({ ...data, bytes: 0 }, PO002), 'Rekaman belum tersimpan.')
  assert.equal(recordingProblem({ ...data, sha256: 'xyz' }, PO002), 'Rekaman belum tersimpan.')
  assert.equal(recordingProblem({ ...data, device: { id: '', name: 'PC' } }, PO002), 'Rekaman belum tersimpan.')
  const sidecar = recordingSidecar({
    recording: data,
    carton: { code: 'CNTG-26-0002-001', number: 'PO.002/CNTG/FLEXO/2026', index: 1, total: 25, bn: 'PX/2/261125-01', ed: '25/11/28' },
    packer: 'Staf Satu',
    station: 'ST-01',
    weightGrams: 12550,
    scanned: 15,
    markers: [{ at: 0, text: 'Label discan: CNTG-26-0002-001' }],
  })
  assert.deepEqual([sidecar.code, sidecar.sha256, sidecar.audio, sidecar.device], ['CNTG-26-0002-001', 'a'.repeat(64), true, { id: 'pc-1', name: 'PC Packing Depan' }])
})

test('qty Hold paling banyak sebesar qty PO', () => {
  assert.equal(holdProblem(376, 'botol penyok', 375), 'Qty Hold paling banyak 375 pcs.')
  assert.equal(holdProblem(375, 'botol penyok', 375), null)
})

test('server menerima nama baru, nama kembar -2 dan seterusnya, serta nama lama dari tab kios lama', () => {
  const id = RECORDING_ID
  const started = new Date('2026-12-11T06:04:04Z')
  const base: RecordingData = { id, path: recordingPath(PO100, started, 'mp4'), container: 'mp4', bytes: 1024, durationMs: 60000, sha256: 'a'.repeat(64), startedAt: started.toISOString(), endedAt: '2026-12-11T06:05:04.000Z', audio: true, device: { id: 'pc-1', name: 'Packing Depan' } }
  const check = (path: string) => recordingProblem({ ...base, path }, PO100)
  for (const path of [base.path, recordingPath(PO100, started, 'mp4', 2), recordingPath(PO100, started, 'mp4', 13), legacyRecordingPath(PO100.code, id, started, 'mp4')]) assert.equal(check(path), null, path)
  for (const path of [
    '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031-1.mp4',
    '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031-02.mp4',
    '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031-x.mp4',
    '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031.webm',
    '2026-12-12/PO.00100_CNTG_FLEXO_2026-002-8992009010031.mp4',
    recordingPath({ ...PO100, index: 3 }, started, 'mp4'),
    recordingPath({ ...PO100, ean13: '8991002010024' }, started, 'mp4'),
    legacyRecordingPath('CNTG-26-0100-003', id, started, 'mp4'),
    legacyRecordingPath(PO100.code, id, started, 'webm'),
  ])
    assert.equal(check(path), 'Rekaman belum tersimpan.', path)
  const { container, ...withoutContainer } = base
  assert.equal(container, 'mp4')
  assert.equal(recordingProblem({ ...withoutContainer, path: legacyRecordingPath(PO100.code, id, started) }, PO100), null)
  assert.equal(recordingProblem({ ...withoutContainer, path: recordingPath(PO100, started, 'webm') }, PO100), null)
})
