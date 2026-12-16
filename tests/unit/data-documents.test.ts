import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement, Fragment } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DocumentDetails } from '@/app/data/document-dialog'
import { sourceRowKey, sourceRows, sourceRowStatus } from '@/app/data/source-rows'
import { sourceColumns } from '@/app/data/source-columns'
import { documentOf } from '@/domain/sop/documents'
import type { SourceKind } from '@/domain/sources/versions'
import type { SourceSummary } from '@/server/services/data-source-service'

const table = (source: SourceKind, active: boolean): SourceSummary => ({ source, name: source, file: `${source}.xlsx`, use: 'uji', active: active ? { n: 1, label: 'Versi 1', origin: 'impor', createdAt: new Date('2026-12-01T03:00:00.000Z'), createdBy: 'Superadmin' } : null })
const SUMMARIES = [table('ean', true), table('karton', true), table('kode', false), table('po', true)]

test('Sumber data berisi empat tabel lalu sembilan dokumen', () => {
  const rows = sourceRows(SUMMARIES)
  assert.equal(rows.length, 13)
  assert.deepEqual(rows.slice(4).map(row => (row.kind === 'document' ? row.document.id : '')), ['sop-karton', 'sop-bn', 'sop-barcode', 'sop-label', 'sop-distribusi', 'layout-label', 'template-label', 'template-po', 'sop-kirim'])
  assert.equal(new Set(rows.map(sourceRowKey)).size, 13)
})

test('status: tabel dipakai, dokumen bertautan, lalu yang belum ada', () => {
  assert.deepEqual(sourceRowStatus({ kind: 'table', summary: table('ean', true) }), { label: 'Dipakai sistem', tone: 'tone-done', rank: 0 })
  assert.deepEqual(sourceRowStatus({ kind: 'document', document: documentOf('sop-bn')! }), { label: 'Lihat dokumen', tone: 'tone-done', rank: 1 })
  assert.deepEqual(sourceRowStatus({ kind: 'document', document: documentOf('template-po')! }), { label: 'Lihat dokumen', tone: 'tone-done', rank: 1 })
  assert.deepEqual(sourceRowStatus({ kind: 'document', document: documentOf('sop-kirim')! }), { label: 'Belum ada', tone: 'tone-attention', rank: 2 })
  assert.deepEqual(sourceRowStatus({ kind: 'table', summary: table('kode', false) }), { label: 'Belum ada', tone: 'tone-attention', rank: 2 })
})

test('dialog dokumen: tautan hanya baca, atau belum ditentukan', () => {
  const linked = renderToStaticMarkup(createElement(DocumentDetails, { document: documentOf('sop-bn')! }))
  for (const text of ['<h3>', 'Dokumen', 'Lihat dokumen', 'Hanya baca, dibuka di Google Docs/Drive.', 'target="_blank"', 'rel="noreferrer"']) assert.ok(linked.includes(text), text)
  assert.ok(!linked.includes('Versi'))
  assert.ok(renderToStaticMarkup(createElement(DocumentDetails, { document: documentOf('sop-kirim')! })).includes('Dokumen belum ditentukan.'))
})

test('Template PO memakai kop surat jalan yang dibuka dari aplikasi sendiri', () => {
  const kop = renderToStaticMarkup(createElement(DocumentDetails, { document: documentOf('template-po')! }))
  for (const text of ['href="/surat-jalan/kop.jpg"', 'Lihat dokumen', 'Hanya baca, dibuka di tab baru.', 'target="_blank"']) assert.ok(kop.includes(text), text)
  assert.ok(!kop.includes('Google'))
  assert.ok(readFileSync(path.join(process.cwd(), 'public/surat-jalan/kop.jpg')).length > 0)
})

test('kolom Dokumen menautkan delapan dokumen', () => {
  const columns = sourceColumns(() => undefined)
  assert.deepEqual(columns.map(column => column.label), ['Sumber data', 'Dipakai untuk', 'Dokumen', 'Versi dipakai', 'Terakhir diubah', 'Status', 'Aksi'])
  const cells = sourceRows(SUMMARIES).map(row => renderToStaticMarkup(createElement(Fragment, null, columns[2]?.cell(row))))
  assert.equal(cells.filter(cell => cell.includes('class="ds-open"')).length, 8)
  assert.equal(cells.filter(cell => cell === '—').length, 5)
})

test('nama halaman Impor Data dengan deskripsi v5', () => {
  const view = readFileSync(path.join(process.cwd(), 'src/app/data/data-view.tsx'), 'utf8')
  assert.ok(view.includes('Data sistem masuk lewat Impor file (.xlsx, .xlsm, .csv). SOP cukup dilihat lewat Lihat dokumen. Setiap perubahan meminta password dan tercatat.'))
  for (const file of ['src/app/data/data-view.tsx', 'src/app/data/page.tsx', 'src/components/workspace/nav.ts', 'src/app/po/po-delete-dialog.tsx']) assert.ok(!readFileSync(path.join(process.cwd(), file), 'utf8').includes('Hubungkan Data'), file)
})
