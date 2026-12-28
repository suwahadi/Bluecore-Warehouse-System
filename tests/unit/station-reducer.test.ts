import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeLabel, enterWeight, INITIAL_STATION, RECORDING_STOPPED, savedNext, stationReducer, stationStep, type StationState } from '@/app/packing/station-reducer'
import { classifyScan } from '@/domain/packing/scan'
import { cartonBarcode14 } from '@/domain/po/barcode'
import type { PackingCarton } from '@/server/services/packing-service'

const barcode = (index: number) => cartonBarcode14({ manufacturerNo: 2, serial: 1, issuedYear: '2026', batch: 1, index })
const OWN_BARCODE = barcode(1)
const OTHER_BARCODE = barcode(2)
const CLOSE_LABEL = 'Untuk menutup, scan BARCODE KARDUS di stiker PRODUKSI kardus ini.'

const carton: PackingCarton = {
  id: 'k1',
  code: 'CNTG-26-0001-001',
  barcode: OWN_BARCODE,
  index: 1,
  total: 2,
  number: 'PO.001/CNTG/FLEXO/2026',
  issue: 1,
  producer: 'Cantiga',
  product: 'Probiomax',
  variant: '500 ml',
  ean13: '8992005050024',
  qty: 2,
  box: 'Kardus L',
  bn: 'PX/2/261117-01',
  ed: '17/11/28',
  label: null,
  labelWeightGrams: 12550,
  rejectedLabels: [],
  poCartons: [
    { index: 1, status: 'packing', qty: 2, scanned: null },
    { index: 2, status: 'siap', qty: 2, scanned: null },
  ],
}

const scan = (state: StationState, text: string) => stationReducer(state, { type: 'scan', input: classifyScan(text) })

const scanning = () => stationReducer(INITIAL_STATION, { type: 'opened', openId: 'o1', carton })

const closing: StationState = { ...INITIAL_STATION, phase: 'close', carton, openId: 'o1', scanned: 2, weightGrams: 12550 }

test('langkah 1 dan 2: kamera mati lalu siap', () => {
  assert.equal(stationStep(INITIAL_STATION, false), 1)
  assert.equal(stationStep(INITIAL_STATION, true), 2)
  assert.equal(stationStep(scanning(), true), 3)
})

test('kardus terbuka langsung ke scan pcs; stiker kardus selesai yang dipakai dihitung label sendiri', () => {
  assert.equal(scanning().phase, 'scan')
  const reused = barcode(7)
  const withLabel = stationReducer(INITIAL_STATION, { type: 'opened', openId: 'o1', carton: { ...carton, label: reused } })
  assert.deepEqual(scan(withLabel, reused).notice, { tone: 'info', text: 'Isi belum penuh: 0 dari 2 pcs.' })
})

test('scan pcs: barang salah, NOMOR PO, label kardus lain, label sendiri terlalu cepat, lalu penuh', () => {
  let state = scanning()
  const wrong = scan(state, '8990000000000')
  assert.deepEqual([wrong.wrong, wrong.scanned, wrong.notice], ['8990000000000', 0, { tone: 'error', text: 'BARANG SALAH. Scan barang yang benar. (8990000000000 tidak dihitung)' }])
  assert.deepEqual(scan(state, 'PO001CNTGFLEXO2026').notice, { tone: 'error', text: 'Kardus sudah terbuka. Scan EAN produk tiap pcs.' })
  assert.deepEqual(scan(state, 'CNTG-26-0001-002').notice, { tone: 'error', text: 'Ini label kardus lain. Selesaikan PO.001/CNTG/FLEXO/2026 · Kardus 1/2 dulu.' })
  state = scan(wrong, '8992005050024')
  assert.deepEqual([state.scanned, state.wrong], [1, null])
  assert.deepEqual(scan(state, OWN_BARCODE).notice, { tone: 'info', text: 'Isi belum penuh: 1 dari 2 pcs.' })
  state = scan(state, '8992005050024')
  assert.deepEqual([state.phase, state.scanned, stationStep(state, true)], ['weigh', 2, 4])
  assert.deepEqual(scan(state, '8992005050024').notice, { tone: 'info', text: 'Isi sudah penuh. Timbang kardus dan isi beratnya.' })
  assert.deepEqual(scan(state, OWN_BARCODE).notice, { tone: 'info', text: 'Timbang dan isi berat dulu, lalu scan label ini.' })
})

test('packing vendor Logisto: barcode 8998 diterima, barcode lama produk yang sama ditolak', () => {
  const logisto = stationReducer(INITIAL_STATION, { type: 'opened', openId: 'o1', carton: { ...carton, producer: 'Logisto', product: 'FishBond', variant: '10 gr', ean13: '8998018001039', box: 'Kardus Logisto' } })
  const old = scan(logisto, '8991018001030')
  assert.deepEqual([old.scanned, old.wrong, old.wrongScans], [0, '8991018001030', 1])
  const right = scan(old, '8998018001039')
  assert.deepEqual([right.scanned, right.wrong], [1, null])
})

test('stiker terbitan yang di-reject dijawab dengan pesannya sendiri selama kardus belum ditutup', () => {
  const old = barcode(9)
  const opened = stationReducer(INITIAL_STATION, { type: 'opened', openId: 'o1', carton: { ...carton, rejectedLabels: [old, 'CNTG-26-0001-009'] } })
  for (const text of [old, 'CNTG-26-0001-009']) {
    const next = scan(opened, text)
    assert.deepEqual([next.notice, next.scanned, next.wrongScans], [{ tone: 'error', text: 'Stiker ini dari PO yang sudah di-reject. Pakai label baru.' }, 0, 1])
  }
  assert.equal(scan({ ...opened, phase: 'weigh', scanned: 2 }, old).notice?.text, 'Stiker ini dari PO yang sudah di-reject. Pakai label baru.')
})

test('scan label kardus lain di langkah tutup meminta pindah kardus fisik, label sendiri menutup', () => {
  assert.deepEqual(closeLabel(closing, { kind: 'carton-barcode', barcode: OWN_BARCODE }), { kind: 'close' })
  assert.deepEqual(closeLabel(closing, { kind: 'carton-code', code: 'CNTG-26-0001-001' }), { kind: 'close' })
  assert.deepEqual(closeLabel(closing, { kind: 'carton-barcode', barcode: OTHER_BARCODE }), { kind: 'retarget', labelText: OTHER_BARCODE })
  assert.deepEqual(closeLabel(closing, { kind: 'po', text: 'PO0018CNTGFLEXO2026' }), { kind: 'notice', text: CLOSE_LABEL })
  assert.deepEqual(scan(closing, 'PO001CNTGFLEXO2026').notice, { tone: 'error', text: CLOSE_LABEL })
  assert.deepEqual(scan(closing, '8992005050024').notice, { tone: 'info', text: 'Kardus sudah penuh. Tutup kardus, lalu scan labelnya.' })
  assert.equal(scan(closing, OTHER_BARCODE), closing)
  const saving = scan(closing, OWN_BARCODE)
  assert.deepEqual([saving.phase, saving.closing, stationStep(saving, true)], ['saving', OWN_BARCODE, 6])
})

test('pindah kardus fisik: kardus dan openId baru, hitungan dan berat tetap, lalu langsung menyimpan', () => {
  const physical = { ...carton, id: 'k2', index: 2, code: 'CNTG-26-0001-002', barcode: OTHER_BARCODE }
  const moved = stationReducer(closing, { type: 'retargeted', openId: 'o2', carton: physical, labelText: OTHER_BARCODE })
  assert.deepEqual([moved.phase, moved.openId, moved.carton?.index, moved.scanned, moved.weightGrams, moved.closing], ['saving', 'o2', 2, 2, 12550, OTHER_BARCODE])
})

test('timbang, ubah berat, menyimpan menolak scan, batal menjaga Terakhir tersimpan', () => {
  let state: StationState = { ...INITIAL_STATION, phase: 'weigh', carton, openId: 'o1', scanned: 2 }
  state = stationReducer(state, { type: 'weight-entered', text: '12550' })
  assert.deepEqual([state.phase, state.weightGrams, stationStep(state, true)], ['close', 12550, 5])
  assert.equal(stationReducer(state, { type: 'edit-weight' }).phase, 'weigh')
  const saving = scan(state, OWN_BARCODE)
  assert.equal(scan(saving, '8992005050024'), saving)
  const cancelled = stationReducer({ ...saving, lastSaved: { number: 'X', index: 2, total: 3 } }, { type: 'cancelled' })
  assert.deepEqual([cancelled.phase, cancelled.carton, cancelled.lastSaved], ['idle', null, { number: 'X', index: 2, total: 3 }])
})

test('tersimpan: timeline sampai Rekaman tersimpan selama jendela sukses tampil, lalu kembali ke Mulai Packing', () => {
  const saved = stationReducer(scan(closing, OWN_BARCODE), { type: 'saved', message: 'Kardus 1 dari 2 tersimpan.', next: null, poDone: false })
  assert.equal(stationStep(saved, true), 7)
  assert.equal(stationStep(saved, false), 7)
  assert.equal(stationStep(stationReducer(saved, { type: 'clear-saved' }), true), 2)
})

test('tersimpan: jendela sukses dengan kardus berikutnya, atau PO selesai', () => {
  const savingState = scan(closing, OWN_BARCODE)
  const next = stationReducer(savingState, { type: 'saved', message: 'Kardus 1 dari 2 tersimpan.', next: 'Berikutnya: Kardus 2/2 · scan NOMOR PO', poDone: false })
  assert.deepEqual(next.saved, { title: 'KARDUS 1/2 TERSIMPAN', detail: 'PO.001/CNTG/FLEXO/2026 · 2 pcs · 12.550 gram · Selesai packing', next: 'Berikutnya: Kardus 2/2 · scan NOMOR PO', poDone: false })
  assert.deepEqual([next.phase, next.carton, next.lastSaved, next.notice], ['idle', null, { number: 'PO.001/CNTG/FLEXO/2026', index: 1, total: 2 }, { tone: 'success', text: 'Kardus 1 dari 2 tersimpan.' }])
  const done = stationReducer(savingState, { type: 'saved', message: 'Kardus 2 dari 2 tersimpan.', next: null, poDone: true })
  assert.equal(done.saved?.title, 'KARDUS 1/2 TERSIMPAN · PO SELESAI')
  assert.deepEqual([done.saved?.detail, done.saved?.next], ['PO.001/CNTG/FLEXO/2026 · semua kardus Selesai packing', 'Scan barcode NOMOR PO lain untuk lanjut'])
  assert.equal(stationReducer(next, { type: 'clear-saved' }).saved, null)
  assert.equal(stationReducer(next, { type: 'opened', openId: 'o3', carton }).saved, null)
})

test('kardus berikutnya untuk jendela sukses: isi penuh dulu, PO selesai bila sisanya selesai', () => {
  assert.deepEqual(savedNext(carton), { next: 'Berikutnya: Kardus 2/2 · scan NOMOR PO', poDone: false })
  const three = { ...carton, total: 3, poCartons: [{ index: 1, status: 'packing' as const, qty: 2, scanned: null }, { index: 2, status: 'packing' as const, qty: 2, scanned: null }, { index: 3, status: 'belum' as const, qty: 1, scanned: null }] }
  assert.deepEqual(savedNext(three), { next: 'Berikutnya: kardus berikutnya · scan NOMOR PO', poDone: false })
  assert.deepEqual(savedNext({ ...carton, poCartons: [carton.poCartons[0]!, { index: 2, status: 'selesai', qty: 2, scanned: 2 }] }), { next: null, poDone: true })
})

test('rekaman putus: scan pcs dan tutup ditolak sampai kardus dibatalkan', () => {
  let state = stationReducer(scanning(), { type: 'recording-broken' })
  assert.deepEqual([state.broken, state.notice], [true, { tone: 'error', text: RECORDING_STOPPED }])
  const after = scan(state, '8992005050024')
  assert.deepEqual([after.scanned, after.notice?.text], [0, RECORDING_STOPPED])
  state = { ...state, phase: 'close', scanned: 2, weightGrams: 12550 }
  assert.deepEqual([scan(state, OWN_BARCODE).phase, scan(state, OWN_BARCODE).notice?.text], ['close', RECORDING_STOPPED])
  assert.equal(stationReducer(state, { type: 'clear-notice' }).notice?.text, RECORDING_STOPPED)
  assert.equal(stationReducer(state, { type: 'cancelled' }).broken, false)
})

const weighing = (labelWeightGrams: number | null): StationState => ({ ...INITIAL_STATION, phase: 'weigh', carton: { ...carton, labelWeightGrams }, openId: 'o1', scanned: 2 })
const MISMATCH = 'BERAT TIDAK SESUAI (selisih +350 g). Tampilkan isi kardus ke kamera dengan jelas, lalu tekan Enter.'
const MANUAL_8400 = 'Berat 8.400 gram. Pastikan angka timbangan dan isi kardus terlihat di kamera dan berat sudah ditulis di label, lalu tekan Enter sekali lagi.'

test('berat sesuai label langsung ke langkah tutup', () => {
  const step = enterWeight(weighing(12550), '12.700')
  assert.deepEqual([step.state.phase, step.state.weightGrams, step.state.confirmation, step.markers], ['close', 12700, null, ['Berat kardus 12,7 kg']])
})

test('berat menyimpang: tetap di timbang, berat lain diproses ulang, Enter kosong mengonfirmasi', () => {
  const warned = enterWeight(weighing(12550), '12900')
  assert.deepEqual([warned.state.phase, warned.state.pending, warned.state.notice, warned.markers], ['weigh', { diffGrams: 350, labelGrams: 12550 }, { tone: 'error', text: MISMATCH }, ['Berat kardus 12,9 kg', 'Berat menyimpang +350 g dari label 12,55 kg']])
  assert.equal(enterWeight(warned.state, 'abc').state.notice?.text, MISMATCH)
  assert.deepEqual([enterWeight(warned.state, '12600').state.phase, enterWeight(warned.state, '12600').state.pending], ['close', null])
  const confirmed = enterWeight(warned.state, '')
  assert.deepEqual([confirmed.state.phase, confirmed.state.pending, confirmed.state.confirmation, confirmed.markers], ['close', null, { check: 'menyimpang', labelGrams: 12550 }, ['Berat menyimpang +350 g dikonfirmasi: isi kardus ditunjukkan ke kamera']])
})

test('label tanpa berat: ketik berat, lalu Enter kosong sekali lagi', () => {
  assert.equal(enterWeight(weighing(null), '').state.notice?.text, 'Isi berat dalam gram, misalnya 12550.')
  const typed = enterWeight(weighing(null), '8400')
  assert.deepEqual([typed.state.phase, typed.state.manualPending, typed.state.notice, typed.markers], ['weigh', true, { tone: 'info', text: MANUAL_8400 }, ['Berat kardus 8,4 kg (ditulis manual)']])
  const confirmed = enterWeight(typed.state, '')
  assert.deepEqual([confirmed.state.phase, confirmed.state.confirmation, confirmed.markers], ['close', { check: 'manual', labelGrams: null }, ['Berat ditulis manual 8,4 kg dikonfirmasi: angka timbangan dan isi kardus ditunjukkan ke kamera']])
})

test('scan saat menunggu konfirmasi mengulang pesan berat; ubah mengosongkan semua keadaan berat', () => {
  const warned = enterWeight(weighing(12550), '12900').state
  assert.equal(scan(warned, '8992005050024').notice?.text, MISMATCH)
  assert.equal(scan(weighing(null), OWN_BARCODE).notice?.text, 'Tampilkan angka timbangan dan isi kardus ke kamera dengan jelas, tulis beratnya di label, lalu ketik berat dan tekan Enter.')
  const edited = stationReducer(enterWeight(warned, '').state, { type: 'edit-weight' })
  assert.deepEqual([edited.phase, edited.weightGrams, edited.pending, edited.manualPending, edited.confirmation], ['weigh', null, null, false, null])
})

test('pindah kardus fisik: kembali timbang bila label kardus fisik menuntut konfirmasi baru', () => {
  const physical = { ...carton, id: 'k2', index: 2, code: 'CNTG-26-0001-002', barcode: OTHER_BARCODE }
  const move = (state: StationState, labelWeightGrams: number | null) => stationReducer(state, { type: 'retargeted', openId: 'o2', carton: { ...physical, labelWeightGrams }, labelText: OTHER_BARCODE })
  assert.equal(move(closing, 12600).phase, 'saving')
  const differs = move(closing, 12000)
  assert.deepEqual([differs.phase, differs.openId, differs.pending, differs.closing, differs.notice?.text], ['weigh', 'o2', { diffGrams: 550, labelGrams: 12000 }, null, 'BERAT TIDAK SESUAI (selisih +550 g). Tampilkan isi kardus ke kamera dengan jelas, lalu tekan Enter.'])
  assert.deepEqual([move(closing, null).phase, move(closing, null).manualPending], ['weigh', true])
  const confirmed: StationState = { ...closing, weightGrams: 12900, confirmation: { check: 'menyimpang', labelGrams: 12550 } }
  assert.equal(move(confirmed, 12550).phase, 'saving')
  assert.equal(move(confirmed, 12000).phase, 'weigh')
})

const typedScan = (state: StationState, text: string, typed: boolean) => stationReducer(state, { type: 'scan', input: classifyScan(text), typed })

test('scan salah sama dengan penanda rekaman: barang salah dan label kardus lain, saat isi dan saat timbang', () => {
  let state = scanning()
  for (const text of ['8990000000000', 'CNTG-26-0001-002', 'PO001CNTGFLEXO2026', carton.ean13, OWN_BARCODE]) state = scan(state, text)
  assert.equal(state.wrongScans, 2)
  for (const text of [carton.ean13, 'CNTG-26-0001-002', carton.ean13]) state = scan(state, text)
  assert.deepEqual([state.phase, state.wrongScans], ['weigh', 3])
})

test('scan salah tidak dihitung setelah rekaman berhenti', () => {
  assert.equal(scan(stationReducer(scanning(), { type: 'recording-broken' }), '8990000000000').wrongScans, 0)
})

test('ketik manual: pembuka, input selama kardus terbuka termasuk yang salah, dan pindah kardus', () => {
  let state = stationReducer(INITIAL_STATION, { type: 'opened', openId: 'o1', carton, typed: true })
  assert.equal(state.typedInputs, 1)
  state = typedScan(typedScan(typedScan(state, '8990000000000', true), carton.ean13, false), carton.ean13, true)
  assert.deepEqual([state.phase, state.typedInputs, state.wrongScans], ['weigh', 3, 1])
  state = stationReducer({ ...state, phase: 'close', weightGrams: 12550 }, { type: 'retargeted', openId: 'o2', carton: { ...carton, id: 'k2' }, labelText: OTHER_BARCODE, typed: true })
  assert.deepEqual([state.phase, state.typedInputs], ['saving', 4])
  assert.equal(scanning().typedInputs, 0)
})

test('angka diisi ulang saat kardus baru dibuka, tersimpan, atau batal; isian berat tidak dihitung', () => {
  const counted: StationState = { ...scanning(), wrongScans: 4, typedInputs: 2 }
  for (const next of [
    stationReducer(counted, { type: 'opened', openId: 'o3', carton }),
    stationReducer(counted, { type: 'saved', message: 'ok', next: null, poDone: false }),
    stationReducer(counted, { type: 'cancelled' }),
  ])
    assert.deepEqual([next.wrongScans, next.typedInputs], [0, 0])
  assert.equal(stationReducer({ ...counted, phase: 'weigh', scanned: 2 }, { type: 'weight-entered', text: '12550' }).typedInputs, 2)
})
