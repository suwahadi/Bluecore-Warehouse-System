import { test } from 'node:test'
import assert from 'node:assert/strict'
import { durationLabel, kgLabel, periodOf, periodStart, REPORT_PERIODS, stationsLabel, teamReport, type ReportCarton, type ReportPeriod } from '@/domain/report/team-report'

const row = (over: Partial<ReportCarton> = {}): ReportCarton => ({
  packerId: 'u1',
  packer: 'Staf Satu',
  station: 'ST-01',
  day: '2026-11-18',
  pcs: 15,
  weightGrams: 12550,
  durationMs: 90_000,
  weightCheck: 'sesuai',
  wrongScans: null,
  typedInputs: null,
  ...over,
})

test('periode memakai kunci prototipe; nilai asing, berulang, atau kosong menjadi Hari ini', () => {
  assert.deepEqual(
    REPORT_PERIODS.map(item => [item.key, item.label]),
    [
      ['today', 'Hari ini'],
      ['week', '7 hari'],
      ['month', '30 hari'],
      ['all', 'Semua'],
    ],
  )
  assert.equal(periodOf('week'), 'week')
  for (const value of ['x', ['week', 'all'], undefined, '']) assert.equal(periodOf(value), 'today')
  const keys: ReportPeriod[] = ['today', 'week', 'month', 'all']
  assert.deepEqual(
    keys.map(key => periodStart(key, '2026-12-04')),
    ['2026-12-04', '2026-11-28', '2026-11-05', null],
  )
})

test('Per packer: jumlah, berat 3 desimal, rata-rata detik dibulatkan, stasiun unik terurut, urut nama', () => {
  const report = teamReport([
    row({ packerId: 'u2', packer: 'Budi', station: 'ST-02', pcs: 10, weightGrams: 1234, durationMs: 61_400, weightCheck: 'menyimpang' }),
    row({ packerId: 'u2', packer: 'Budi', station: 'ST-01', pcs: 5, weightGrams: 1000, durationMs: 62_600, weightCheck: 'manual' }),
    row({ packerId: 'u1', packer: 'Adi', station: null, durationMs: null }),
  ])
  assert.deepEqual(
    report.packers.map(item => item.packer),
    ['Adi', 'Budi'],
  )
  assert.deepEqual(report.packers[1], { id: 'u2', packer: 'Budi', stations: ['ST-01', 'ST-02'], cartons: 2, pcs: 15, kg: 2.234, seconds: 62, wrong: null, typed: null, weightWarnings: 1, manualWeights: 1 })
  assert.deepEqual([report.packers[0]!.stations, report.packers[0]!.seconds], [[], null])
})

test('scan salah dan ketik manual: null bila belum tercatat, jumlah dari kardus yang tercatat saja', () => {
  const report = teamReport([row({ wrongScans: 2, typedInputs: 0 }), row(), row({ packerId: 'u2', packer: 'Budi' })])
  assert.deepEqual(
    report.packers.map(item => [item.packer, item.wrong, item.typed]),
    [
      ['Budi', null, null],
      ['Staf Satu', 2, 0],
    ],
  )
  assert.equal(report.totals.wrong, 2)
  assert.equal(teamReport([row()]).totals.wrong, null)
})

test('dua akun bernama sama tetap dua baris', () => {
  assert.deepEqual(
    teamReport([row({ packerId: 'b' }), row({ packerId: 'a' })]).packers.map(item => item.id),
    ['a', 'b'],
  )
})

test('Per hari terbaru dulu, kartu menjumlah semua kardus', () => {
  const report = teamReport([row({ day: '2026-11-17' }), row({ pcs: 10, durationMs: 30_000 }), row({ pcs: 5, durationMs: 60_000 })])
  assert.deepEqual(report.days, [
    { day: '2026-11-18', cartons: 2, pcs: 15 },
    { day: '2026-11-17', cartons: 1, pcs: 15 },
  ])
  assert.deepEqual(report.totals, { cartons: 3, pcs: 30, seconds: 60, wrong: null })
  assert.deepEqual(teamReport([]), { packers: [], days: [], totals: { cartons: 0, pcs: 0, seconds: null, wrong: null } })
})

test('format durasi, stasiun, dan berat seperti prototipe', () => {
  assert.deepEqual([null, 45, 60, 134].map(durationLabel), ['—', '45 dtk', '1 mnt 0 dtk', '2 mnt 14 dtk'])
  assert.deepEqual([stationsLabel(['ST-01', 'ST-02']), stationsLabel([]), stationsLabel(['ST-ADMIN'])], ['Stasiun 01, Stasiun 02', '—', 'Stasiun ADMIN'])
  assert.deepEqual([125.5, 2.234, 1234.567].map(kgLabel), ['125,5', '2,23', '1.234,57'])
})
