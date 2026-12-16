import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const css = readFileSync(path.join(process.cwd(), 'src/components/workspace/data-sheet.css'), 'utf8')

const declarationsFor = (selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => (head ?? '').split(',').some(part => part.trim().endsWith(selector)))
    .map(([, , body]) => body ?? '')
    .join(';')

test('angka di sel kolom angka tetap satu baris', () => {
  assert.match(declarationsFor('.sheet-table .sheet-num'), /white-space:nowrap/)
})

test('judul kolom angka boleh turun baris dan rata kanan, supaya tidak menimpa judul kolom sebelahnya', () => {
  assert.match(declarationsFor('.sheet-table th.sheet-num'), /white-space:normal/)
  assert.match(declarationsFor('.sheet-table th.sheet-num .picking-th-sort'), /text-align:right/)
})

test('kata judul yang lebih lebar dari kolom yang dipersempit dipatahkan di dalam kolomnya', () => {
  assert.match(declarationsFor('.picking-sheet table.is-resizable thead th'), /overflow-wrap:anywhere/)
})
