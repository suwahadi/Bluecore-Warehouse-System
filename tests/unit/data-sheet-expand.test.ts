import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8')

const WRAPPERS = ['sa-table', 'sheet-table', 'picking-sheets', 'picking-sheet']

const dialogPath = (depth: number): string => `.picking-expand-dialog${WRAPPERS.slice(0, depth + 1).map(name => `>.${name}`).join('')}`

const declarationsFor = (css: string, selector: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => (head ?? '').split(',').some(part => part.trim().endsWith(selector)))
    .map(([, , body]) => body ?? '')
    .join(';')

test('isi dialog Expand memakai pembungkus tabel yang sama dengan tampilan biasa', () => {
  const source = read('src/components/workspace/data-sheet.tsx')
  assert.match(source, /<DialogContent className="picking-expand-dialog"[^>]*>\s*<DialogTitle[^\n]*\n\s*<SheetFrame /)
  assert.match(source, /<div className=\{`sa-table \$\{className\}\$\{fill \? ' is-fill' : ''\}`\}>\s*<div className="[^"]*\bsheet-table">\s*<div className="picking-sheets[^"]*">\s*<section className="picking-sheet\b/)
})

test('dialog Expand: tiap pembungkus menyusut ke tinggi dialog sehingga tabel menggulir di dalamnya', () => {
  const css = read('src/components/workspace/data-sheet.css')
  WRAPPERS.forEach((_, depth) => {
    const declarations = declarationsFor(css, dialogPath(depth))
    assert.match(declarations, /min-height:0(?![.\d])/, `${dialogPath(depth)} tanpa min-height:0`)
    assert.match(declarations, /(^|;)flex:/, `${dialogPath(depth)} tanpa flex`)
  })
  WRAPPERS.slice(0, -1).forEach((_, depth) => assert.match(declarationsFor(css, dialogPath(depth)), /display:flex/, `${dialogPath(depth)} bukan flex`))
})

test('dialog Expand: .picking-sheets tetap flex di lebar 761–1199 px yang memaksanya block', () => {
  const css = read('src/components/workspace/data-sheet.css')
  assert.match(css, /\.picking-sheets\{display:block!important\}/)
  assert.match(declarationsFor(css, dialogPath(WRAPPERS.indexOf('picking-sheets'))), /display:flex!important/)
})
