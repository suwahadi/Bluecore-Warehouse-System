import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8')

const PAGE_ONLY = /op-station|op-roles-panel|op-role-grid|op-last-login/

const ruleHeads = (css: string): string[] =>
  [...css.matchAll(/([^{};]+)\{/g)].map(match => (match[1] ?? '').trim()).filter(head => head && !head.startsWith('@'))

test('gaya komponen bersama tersedia untuk semua halaman berkerangka', () => {
  const shared = read('src/components/workspace/components.css')
  for (const selector of ['.page-heading', '.op-management-summary', '.op-management-tabs', '.op-panel', '.op-small-search', '.op-data-table', '.op-pill', '.op-empty', '.op-modal', '.op-form', '.op-error-text', '.app-toast']) {
    assert.ok(ruleHeads(shared).some(head => head.includes(selector)), `${selector} tidak ada di components.css`)
  }
})

test('management.css hanya berisi gaya khusus halaman pengelolaan', () => {
  for (const file of ['src/app/management/management.css', 'src/app/management/management-adjust.css']) {
    const strays = ruleHeads(read(file)).filter(head => !PAGE_ONLY.test(head))
    assert.deepEqual(strays, [], `${file} berisi gaya bersama`)
  }
})

test('halaman 404 root tidak mengimpor CSS sendiri, karena CSS itu di-preload di setiap halaman', () => {
  assert.doesNotMatch(read('src/app/not-found.tsx'), /import\s+['"][^'"]+\.css['"]/)
  assert.match(read('src/app/layout.tsx'), /import '\.\/home\.css'/)
})

test('html memakai scroll halus, jadi root layout memberi tahu Next lewat data-scroll-behavior', () => {
  assert.match(read('src/app/globals.css'), /scroll-behavior: smooth/)
  assert.match(read('src/app/layout.tsx'), /<html [^>]*data-scroll-behavior="smooth"/)
})

test('kerangka Staf memuat gaya komponen bersama, supaya galat tombol Ganti staf bergaya', () => {
  assert.match(read('src/components/staff/staff-shell.tsx'), /import '@\/components\/workspace\/components\.css'/)
})
