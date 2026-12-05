import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { addProducerBody, addProducerProblem } from '@/app/list-produsen/add-producer'
import { producerColumns, producerSearchText } from '@/app/list-produsen/producer-columns'
import { ProducerHistory } from '@/app/list-produsen/producer-history'
import type { SheetColumn } from '@/components/workspace/data-sheet'
import type { ProducerRow } from '@/server/services/producer-list-service'

const ROW: ProducerRow = { id: 'p1', code: 'CNTG', name: 'Cantiga', manufacturerNo: 2, labelName: null, status: 'active', activeAdmins: 1, hasPurchaseOrders: true, version: 3, poCount: 2, activeStaff: 5, address: 'Jl. Uji 1', phone: '0800' }

const noop = (): void => undefined

const render = (element: Parameters<typeof renderToStaticMarkup>[0]): string => renderToStaticMarkup(element)

const cell = <T,>(column: SheetColumn<T>, row: T): string => render(createElement(Fragment, null, column.cell(row)))

test('kolom List Produsen sesuai prototipe ditambah Ubah', () => {
  assert.deepEqual(
    producerColumns(noop).map(column => [column.label, column.width, Boolean(column.sortValue)]),
    [
      ['Produsen', 220, true],
      ['Kode PO', 104, true],
      ['Kode BN (M)', 112, true],
      ['PO', 80, true],
      ['Akun aktif', 136, true],
      ['Alamat · Telp (surat jalan)', 260, true],
      ['Status', 120, true],
      ['PO', 148, false],
      ['Akun Admin', 180, false],
      ['Ubah', 120, false],
    ],
  )
})

test('sel produsen aktif: kode, akun, kontak, status, tautan', () => {
  const cells = producerColumns(noop).map(column => cell(column, ROW))
  assert.equal(cells[1], '<code>CNTG</code>')
  assert.equal(cells[4], '1 admin · 5 staf')
  assert.equal(cells[5], 'Jl. Uji 1<small>0800</small>')
  assert.equal(cells[6], '<span class="resi-status tone-done">Aktif</span>')
  assert.ok(cells[7]!.includes('href="/po?produsen=p1"') && cells[7]!.includes('Lihat PO'))
  assert.ok(cells[8]!.includes('href="/management?tambah=admin&amp;produsen=p1"') && cells[8]!.includes('Tambah Admin'))
  assert.ok(cells[9]!.includes('aria-label="Ubah Cantiga"'))
})

test('produsen nonaktif tanpa Admin dan tanpa kontak', () => {
  const cells = producerColumns(noop).map(column => cell(column, { ...ROW, status: 'inactive', activeAdmins: 0, manufacturerNo: null, address: null, phone: null }))
  assert.deepEqual([cells[2], cells[5], cells[6], cells[7], cells[8]], ['—', '<span class="ds-hint">Belum diisi</span>', '<span class="resi-status tone-attention">Nonaktif</span>', '—', '—'])
  assert.ok(cells[9]!.includes('Ubah'))
  assert.equal(cell(producerColumns(noop)[8]!, { ...ROW, activeAdmins: 0 }).includes('Buat akun Admin'), true)
  assert.equal(cell(producerColumns(noop)[5]!, { ...ROW, phone: null }), 'Jl. Uji 1<small>Telp belum diisi</small>')
  assert.equal(cell(producerColumns(noop)[5]!, { ...ROW, address: null }), '—<small>0800</small>')
})

test('form tambah: M wajib, body yang dikirim', () => {
  const form = { name: ' Cantiga ', code: 'CNTG', manufacturerNo: '', labelName: '', note: 'baru', password: 'x' }
  assert.equal(addProducerProblem(form), 'Isi Kode BN (M).')
  assert.equal(addProducerProblem({ ...form, manufacturerNo: '7' }), null)
  assert.deepEqual(addProducerBody({ ...form, manufacturerNo: '7' }), { code: 'CNTG', name: ' Cantiga ', manufacturerNo: 7, labelName: null, note: 'baru' })
  assert.equal(producerSearchText(ROW), 'Cantiga CNTG')
})

test('Riwayat kosong tidak tampil; baris memakai waktu WIB dan tanda kosong', () => {
  assert.equal(render(createElement(ProducerHistory, { rows: [] })), '')
  const html = render(createElement(ProducerHistory, { rows: [{ id: 1, at: '2026-12-04T07:05:00.000Z', by: null, change: 'Tambah Cantiga (CNTG)', note: null }] }))
  for (const text of ['<h2>Riwayat</h2>', '<th scope="row">04 Des 2026, 14.05</th>', '<td>—</td>', 'Tambah Cantiga (CNTG)']) assert.ok(html.includes(text), text)
})

test('halaman /list-produsen dijaga izin producer.read', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/list-produsen/page.tsx'), 'utf8')
  for (const text of ["includes('producer.read')", "redirect('/login')", 'notFound()', "'List Produsen · Bluecore'", 'activeHref="/list-produsen"']) assert.ok(page.includes(text), text)
})
