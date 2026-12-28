import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { columnsFor } from '@/app/kardus/carton-columns'
import { cartonFilterChips, cartonQuery } from '@/app/kardus/carton-filters'
import { cartonIssueText } from '@/domain/po/number'
import { cartonTone } from '@/domain/po/status'
import type { CartonListRow } from '@/server/services/carton-list-service'

const ROW: CartonListRow = {
  id: 'k1',
  producer: 'Cantiga',
  number: 'PO.0047/CNTG/FLEXO/2026',
  issue: 1,
  rejected: null,
  index: 5,
  total: 25,
  code: 'CNTG-26-0047-005',
  barcode: '02260047010055',
  product: 'Probiomax',
  variant: '500 ml',
  qty: 15,
  bn: 'PX/2/261117-01',
  packing: null,
  status: 'Siap packing',
  shipment: null,
  recorded: false,
}

const textOf = (row: CartonListRow, key: string): string => {
  const column = columnsFor('superadmin').find(item => item.key === key)
  return renderToStaticMarkup(createElement(Fragment, null, column?.cell(row) as ReactNode))
}

test('Admin hanya produsennya; kolom Produsen hanya untuk Superadmin', () => {
  assert.deepEqual(columnsFor('admin').map(column => column.label), ['Kardus', 'Produk', 'Isi', 'BN', 'Packing', 'Status', 'Aksi'])
  assert.deepEqual(columnsFor('superadmin').map(column => column.label), ['Kardus', 'Produsen', 'Produk', 'Isi', 'BN', 'Packing', 'Status', 'Aksi'])
})

test('kardus menyebut nomor PO, urutan, kode berspasi, dan terbitan bila pernah di-reject', () => {
  assert.match(textOf(ROW, 'carton'), /PO\.0047\/CNTG\/FLEXO\/2026 · <b>Kardus 5\/25<\/b>/)
  assert.doesNotMatch(textOf(ROW, 'carton'), /Terbitan/)
  assert.match(textOf({ ...ROW, issue: 2 }, 'carton'), /Terbitan ke-2 · pernah reject 1 kali/)
})

test('kardus terbitan lama menampilkan alasan dan tanggal reject, dan statusnya Ditarik', () => {
  const old: CartonListRow = { ...ROW, status: 'Ditarik', rejected: { reason: 'Label salah', at: '2026-12-28T03:00:00.000Z' } }
  assert.match(textOf(old, 'carton'), /Terbitan ke-1 · sudah di-reject/)
  assert.match(textOf(old, 'status'), /tone-attention[^>]*>Ditarik<.*Di-reject 28 Des 2026[^<]*: Label salah/)
})

test('tautan video hanya bila ada rekaman', () => {
  assert.equal(textOf(ROW, 'action'), '')
  assert.match(textOf({ ...ROW, recorded: true }, 'action'), /href="\/videos\?resi=CNTG-26-0047-005"/)
})

test('keterangan terbitan', () => {
  assert.deepEqual(
    [cartonIssueText({ issue: 1, rejected: null }), cartonIssueText({ issue: 3, rejected: null }), cartonIssueText({ issue: 1, rejected: { reason: '', at: '' } })],
    [null, 'Terbitan ke-3 · pernah reject 2 kali', 'Terbitan ke-1 · sudah di-reject'],
  )
})

test('warna status kardus', () => {
  assert.deepEqual((['Siap packing', 'Dipacking', 'Selesai packing', 'Siap jalan', 'Terkirim', 'Ditarik'] as const).map(cartonTone), ['ready', 'ready', 'done', 'done', 'done', 'attention'])
})

test('alamat filter dan chip', () => {
  assert.equal(cartonQuery({}), '')
  assert.equal(cartonQuery({ cari: 'PO.1', status: 'siap-jalan', berat: undefined }), '?cari=PO.1&status=siap-jalan')
  assert.deepEqual(
    cartonFilterChips({ cari: 'x', status: 'ditarik', po: 'PO.1', berat: 'manual', produsen: 'p1' }, 'Cantiga'),
    [
      { key: 'berat', label: 'Berat ditulis manual' },
      { key: 'produsen', label: 'Produsen: Cantiga' },
      { key: 'status', label: 'Status: Ditarik' },
      { key: 'po', label: 'PO: PO.1' },
    ],
  )
  assert.deepEqual(cartonFilterChips({ berat: 'menyimpang' }, ''), [{ key: 'berat', label: 'Berat menyimpang' }])
})
