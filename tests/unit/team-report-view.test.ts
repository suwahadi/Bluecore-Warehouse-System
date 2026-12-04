import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DAY_COLUMNS, PACKER_COLUMNS, packerSearchText } from '@/app/reports/report-columns'
import { ReportActions, ReportCards } from '@/app/reports/report-parts'
import type { SheetColumn } from '@/components/workspace/data-sheet'
import type { PackerRow } from '@/domain/report/team-report'

const PACKER: PackerRow = { id: 'u1', packer: 'Staf Satu', stations: ['ST-01', 'ST-02'], cartons: 2, pcs: 30, kg: 25.1, seconds: 95, wrong: 3, typed: null, weightWarnings: 1, manualWeights: 0 }

const noop = (): void => undefined

const render = (element: Parameters<typeof renderToStaticMarkup>[0]): string => renderToStaticMarkup(element)

const cell = <T,>(column: SheetColumn<T>, row: T): string => render(createElement(Fragment, null, column.cell(row)))

test('kolom Per packer dan Per hari sesuai prototipe', () => {
  assert.deepEqual(
    PACKER_COLUMNS.map(column => [column.label, column.width]),
    [
      ['Packer', 168],
      ['Kardus', 96],
      ['Pcs', 104],
      ['Berat (kg)', 130],
      ['Rata-rata per kardus', 168],
      ['Scan salah', 112],
      ['Ketik manual', 128],
      ['Berat menyimpang', 150],
      ['Berat ditulis manual', 170],
    ],
  )
  assert.deepEqual(
    DAY_COLUMNS.map(column => [column.label, column.width]),
    [
      ['Tanggal', 200],
      ['Kardus dipacking', 208],
      ['Pcs', 160],
    ],
  )
  assert.deepEqual(
    PACKER_COLUMNS.filter(column => !column.numeric).map(column => column.key),
    [PACKER_COLUMNS[0]!.key],
  )
})

test('sel Per packer: stasiun, berat, durasi, tanda belum tercatat, dan pil berat', () => {
  const cells = Object.fromEntries(PACKER_COLUMNS.map(column => [column.label, cell(column, PACKER)]))
  assert.equal(cells['Packer'], '<strong>Staf Satu</strong><small>Stasiun 01, Stasiun 02</small>')
  assert.deepEqual([cells['Berat (kg)'], cells['Rata-rata per kardus'], cells['Scan salah'], cells['Ketik manual']], ['25,1', '1 mnt 35 dtk', '3', '—'])
  assert.equal(cells['Berat menyimpang'], '<b class="ob-weight-warn">1</b>')
  assert.equal(cells['Berat ditulis manual'], '0')
})

test('sel Per hari menampilkan tanggal tebal id-ID', () => {
  assert.equal(cell(DAY_COLUMNS[0]!, { day: '2026-12-04', cartons: 3, pcs: 45 }), '<strong>04 Des 2026</strong>')
})

test('kartu ringkasan dan aksi periode/ekspor', () => {
  const cards = render(createElement(ReportCards, { totals: { cartons: 1280, pcs: 11520, seconds: 134, wrong: null } }))
  for (const text of ['<dt>Kardus dipacking</dt><dd>1.280</dd>', '<dt>Pcs</dt><dd>11.520</dd>', '<dt>Rata-rata per kardus</dt><dd>2 mnt 14 dtk</dd>', '<dt>Scan salah</dt><dd>—</dd>', 'class="ob-cards"']) assert.ok(cards.includes(text), text)
  const actions = render(createElement(ReportActions, { period: 'week', canExport: false, onPeriod: noop, onExport: noop }))
  for (const text of ['class="ob-period"', '<span class="sr-only">Periode</span>', 'aria-label="Filter periode"', '<option value="week" selected="">7 hari</option>', 'Export CSV', 'disabled=""']) assert.ok(actions.includes(text), text)
})

test('halaman /reports dijaga izin report.read dan memakai periode dari alamat', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/reports/page.tsx'), 'utf8')
  for (const text of ["includes('report.read')", "redirect('/login')", 'notFound()', 'periodOf(', "'Laporan Tim · Bluecore'", 'activeHref="/reports"']) assert.ok(page.includes(text), text)
})

test('pil berat terbaca di tema Gelap dan Kontras', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/app/po/po.css'), 'utf8')
  for (const rule of [':is([data-theme=dark],[data-theme=contrast]) .ob-weight-warn{', ':is([data-theme=dark],[data-theme=contrast]) .ob-weight-manual{']) assert.ok(css.includes(rule), rule)
})

test('cari packer cocok dengan nama, kode stasiun, dan label stasiun yang tampil', () => {
  const text = packerSearchText(PACKER).toLowerCase()
  for (const query of ['staf satu', 'st-02', 'stasiun 01']) assert.ok(text.includes(query), query)
})
