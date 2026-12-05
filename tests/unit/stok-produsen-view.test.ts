import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { stockColumns } from '@/app/produsen/stock-columns'
import { initialProducerOf, stockFilter, stockFilterChips, stockSearchText } from '@/app/produsen/stock-filters'
import type { StockRow } from '@/domain/producer/stock'

const ROW: StockRow = {
  key: 'p1:8990000000011',
  producerId: 'p1',
  producer: 'Cantiga',
  product: 'Probiomax',
  variant: '500 ml',
  ean13: '8990000000011',
  poCount: 3,
  ordered: 47724,
  packed: 1200,
  shipped: 600,
  status: 'Proses packing',
  lastPacked: '2026-12-05T07:05:00.000Z',
}

const cells = (row: StockRow): string[] => stockColumns.map(column => renderToStaticMarkup(createElement(Fragment, null, column.cell(row))))

test('kolom Stok Produsen: data PO menggantikan Gudang, Packing, Karantina', () => {
  assert.deepEqual(
    stockColumns.map(column => [column.label, column.width, Boolean(column.sortValue)]),
    [
      ['Produsen', 160, true],
      ['Produk', 240, true],
      ['EAN-13', 140, true],
      ['PO', 80, true],
      ['Dipesan', 120, true],
      ['Dipacking', 120, true],
      ['Terkirim', 120, true],
      ['Status', 160, true],
      ['Terakhir dipacking', 180, true],
    ],
  )
})

test('sel: produk dan ukuran, EAN, angka ribuan, status, waktu WIB', () => {
  const html = cells(ROW)
  assert.equal(html[1], '<strong>Probiomax</strong><small>500 ml</small>')
  assert.equal(html[2], '<code>8990000000011</code>')
  assert.deepEqual(html.slice(3, 7), ['3', '47.724', '1.200', '600'])
  assert.equal(html[7], '<span class="resi-status tone-ready">Proses packing</span>')
  assert.equal(html[8], '5 Des 2026, 14.05')
  const empty = cells({ ...ROW, ean13: null, status: 'Terkirim', lastPacked: null })
  assert.deepEqual([empty[2], empty[7], empty[8]], ['—', '<span class="resi-status tone-done">Terkirim</span>', '<span class="ds-hint">Belum ada</span>'])
})

test('pencarian, produsen awal dari alamat, filter baris, dan chip', () => {
  const text = stockSearchText(ROW)
  for (const part of ['Probiomax', '500 ml', '8990000000011', 'Cantiga']) assert.ok(text.includes(part), part)
  assert.equal(stockSearchText({ ...ROW, ean13: null }).includes('null'), false)
  const producers = [{ id: 'p1' }]
  assert.deepEqual([initialProducerOf('p1', producers), initialProducerOf('salah', producers), initialProducerOf(undefined, producers)], ['p1', '', ''])
  const other: StockRow = { ...ROW, key: 'p2:x', producerId: 'p2', status: 'Terkirim' }
  assert.deepEqual([ROW, other].filter(stockFilter('p1', '')).map(row => row.key), [ROW.key])
  assert.deepEqual([ROW, other].filter(stockFilter('', 'Terkirim')).map(row => row.key), ['p2:x'])
  assert.deepEqual([ROW, other].filter(stockFilter('', '')).length, 2)
  assert.deepEqual(stockFilterChips({ producerName: 'Cantiga', status: 'Terkirim' }), [
    { key: 'producer', label: 'Produsen: Cantiga' },
    { key: 'status', label: 'Status: Terkirim' },
  ])
  assert.deepEqual(stockFilterChips({ producerName: '', status: '' }), [])
})

test('halaman /produsen dijaga izin producer.read', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/produsen/page.tsx'), 'utf8')
  for (const text of ["includes('producer.read')", "redirect('/login')", 'notFound()', "'Stok Produsen · Bluecore'", 'activeHref="/produsen"']) assert.ok(page.includes(text), text)
})
