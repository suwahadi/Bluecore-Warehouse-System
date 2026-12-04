import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toCsv } from '@/domain/csv'
import { teamCsv, teamCsvName } from '@/domain/report/team-csv'
import type { PackerRow } from '@/domain/report/team-report'

const packer: PackerRow = { id: 'u1', packer: 'Staf Satu', stations: ['ST-01', 'ST-02'], cartons: 2, pcs: 30, kg: 25.1, seconds: 95, wrong: 3, typed: null, weightWarnings: 1, manualWeights: 0 }

test('CSV Laporan Tim: BOM, titik koma, CRLF, kepala prototipe, koma desimal, sel kosong untuk null', () => {
  assert.equal(
    teamCsv([packer]),
    '﻿"Packer";"Stasiun";"Kardus";"Pcs";"Berat kg";"Detik per kardus";"Scan salah";"Ketik manual";"Berat menyimpang";"Berat ditulis manual"\r\n"Staf Satu";"ST-01, ST-02";"2";"30";"25,1";"95";"3";"";"1";"0"\r\n',
  )
})

test('nama packer berawalan rumus diberi kutip tunggal dan kutip ganda digandakan', () => {
  const csv = teamCsv([{ ...packer, packer: '=HYPERLINK("x")', seconds: null }])
  assert.ok(csv.includes('\r\n"\'=HYPERLINK(""x"")";'))
  assert.ok(csv.includes(';"25,1";"";"3";'))
})

test('nama file CSV dan pemisah bawaan toCsv tetap koma', () => {
  assert.equal(teamCsvName('week', '2026-12-04'), 'laporan-tim-week-2026-12-04.csv')
  assert.equal(toCsv([['a', 'b']]), '﻿"a","b"\r\n')
})
