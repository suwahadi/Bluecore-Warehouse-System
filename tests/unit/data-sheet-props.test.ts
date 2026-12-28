import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { FileText } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../support/stylesheets'
import { DataSheet, type DataSheetProps } from '@/components/workspace/data-sheet'

type Row = { id: string; name: string }

const ROWS: Row[] = [
  { id: '1', name: 'MaxOil' },
  { id: '2', name: 'Probiomax' },
  { id: '3', name: 'Pelet' },
]

const render = (overrides: Partial<DataSheetProps<Row>> = {}): string =>
  renderToStaticMarkup(
    createElement(DataSheet<Row>, {
      title: 'Daftar PO',
      icon: FileText,
      unit: 'PO',
      columns: [{ key: 'name', label: 'Produk', width: 120, cell: row => row.name }],
      rows: ROWS,
      rowKey: row => row.id,
      searchPlaceholder: 'Cari',
      searchText: row => row.name,
      emptyText: 'Belum ada PO',
      expandable: true,
      ...overrides,
    }),
  )

test('kata kunci awal mengisi pencarian dan menyaring baris', () => {
  const markup = render({ initialQuery: 'max' })
  assert.match(markup, /<input placeholder="Cari" value="max"\/>/)
  assert.ok(markup.includes('Probiomax'))
  assert.ok(!markup.includes('Pelet'))
  assert.ok(markup.includes('2 dari 3 PO'))
})

test('tombol di kepala tabel berada sebelum Expand dan menerima baris yang tampil', () => {
  const markup = render({ initialQuery: 'max', headerActions: visible => createElement('button', { type: 'button' }, `Ekspor ${visible.map(row => row.id).join()}`) })
  assert.match(markup, /<div class="picking-head-actions"><button type="button">Ekspor 1,2<\/button><button type="button" class="picking-expand"/)
})

test('catatan pencarian hanya tampil saat ada kata kunci', () => {
  const searchNote = (query: string) => createElement('p', { className: 'catatan' }, `dicari: ${query}`)
  assert.match(render({ initialQuery: ' max ', searchNote }), /<p class="catatan">dicari: max<\/p>/)
  assert.doesNotMatch(render({ searchNote }), /catatan/)
})

test('PO, PO Tersimpan, dan List Kardus memakai tabel yang mengisi layar', () => {
  for (const file of ['po/po-view.tsx', 'po/tersimpan/stored-view.tsx', 'kardus/carton-list-view.tsx']) {
    const source = readFileSync(path.join(process.cwd(), 'src/app', file), 'utf8')
    assert.match(source, /<div className="page-fill">/, file)
    assert.match(source, /<DataSheet\n[^<]*\n\s+fill\n/, file)
  }
})

test('di ponsel judul halaman tidak menyisakan ruang kosong dan kepala tabel boleh turun baris', () => {
  const css = (file: string) => readFileSync(path.join(process.cwd(), 'src', file), 'utf8')
  assert.match(css('components/workspace/data-sheet.css'), /@media screen and \(max-width:760px\)\{html body \.page-heading>div:first-child\{flex:none\}html body \.picking-sheet>header,html body \.picking-head-actions\{flex-wrap:wrap\}\}/)
  assert.match(css('app/po/po.css'), /@media \(max-width:600px\)\{\.po-kinds button\{gap:4px;padding:0 8px\}\}/)
})

test('tabel yang mengisi layar memakai sisa tinggi, minimal delapan baris', () => {
  assert.match(render({ fill: true, className: 'po-table' }), /^<div class="sa-table po-table is-fill">/)
  assert.doesNotMatch(render(), /is-fill/)
  const css = readFileSync(path.join(process.cwd(), 'src/components/workspace/data-sheet.css'), 'utf8')
  assert.match(css, /\.page-fill\{[^}]*min-height:calc\(100dvh - [^}]*display:flex/)
  for (const selector of ['.page-fill>.sa-table.is-fill', '.is-fill>.sheet-table', '.is-fill>.sheet-table>.picking-sheets', '.is-fill>.sheet-table>.picking-sheets>.picking-sheet']) {
    const rule = css.split('\n').find(line => line.includes(`${selector}{`))
    assert.ok(rule, selector)
    assert.match(rule, /flex:1 0 0px|flex:1 0 auto/, selector)
    assert.match(rule, /display:flex/, selector)
  }
  assert.match(css, /\.sa-table\.is-fill \.picking-grid-scroll\{[^}]*flex:1 0 0px!important[^}]*min-height:\d+px!important[^}]*overflow:auto/)
})
