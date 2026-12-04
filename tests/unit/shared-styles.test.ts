import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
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

const themeColor = (globals: string, theme: string, name: string): string => {
  const block = globals.match(new RegExp(`\\[data-theme="${theme}"\\]:root \\{([^}]*)\\}`))?.[1] ?? ''
  const value = block.match(new RegExp(`--${name}: ([^;]+);`))?.[1]?.trim()
  assert.ok(value, `--${name} tema ${theme} tidak ditemukan di globals.css`)
  const alias = value.match(/^var\(--([a-z-]+)\)$/)?.[1]
  return alias ? themeColor(globals, theme, alias) : value
}

const relativeLuminance = (hex: string): number => {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5]
    .map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(channel => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const contrastRatio = (first: string, second: string): number => {
  const [light, dark] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

test('tautan breadcrumb terbaca di tema Gelap dan Kontras (kontras minimal 4,5)', () => {
  const globals = read('src/app/globals.css')
  const shared = read('src/components/workspace/components.css')
  for (const theme of ['dark', 'contrast']) {
    const rule = [...shared.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(match => (match[1] ?? '').includes(`data-theme=${theme}`) && (match[1] ?? '').includes('.page-crumbs a'))
    const color = rule?.[2]?.match(/(?:^|;)color:(#[0-9a-f]{6})/i)?.[1] ?? themeColor(globals, theme, 'primary')
    const ratio = contrastRatio(color, themeColor(globals, theme, 'background'))
    assert.ok(ratio >= 4.5, `breadcrumb tema ${theme}: kontras ${ratio.toFixed(2)}`)
  }
})

test('teks redup yang memakai --muted-foreground terbaca di atas kartu tema Gelap dan Kontras', () => {
  const globals = read('src/app/globals.css')
  for (const theme of ['dark', 'contrast']) {
    const ratio = contrastRatio(themeColor(globals, theme, 'muted-foreground'), themeColor(globals, theme, 'card'))
    assert.ok(ratio >= 4.5, `--muted-foreground tema ${theme}: kontras ${ratio.toFixed(2)}`)
  }
})

test('kerangka Staf memuat gaya komponen bersama, supaya galat tombol Ganti staf bergaya', () => {
  assert.match(read('src/components/staff/staff-shell.tsx'), /import '@\/components\/workspace\/components\.css'/)
})

const sourceText = (): string =>
  readdirSync(path.join(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file))
    .map(file => read(path.join('src', file)))
    .join('\n')

test('pengiriman.css hanya memuat kelas yang dipakai kode', () => {
  const code = sourceText()
  const classes = new Set(ruleHeads(read('src/app/pengiriman/pengiriman.css')).flatMap(head => [...head.matchAll(/\.([a-z][\w-]*)/gi)].map(match => match[1] ?? '')))
  const unused = [...classes].filter(name => !new RegExp(`(^|[^\\w-])${name}($|[^\\w-])`).test(code))
  assert.deepEqual(unused, [])
})

test('teks BN dan ED di label batch tebal, di lembar cetak dan di contoh label', () => {
  const rule = read('src/app/po/label.css').match(/(?:^|\})\s*\.tj-text\{([^}]*)\}/m)?.[1]
  assert.ok(rule, 'aturan .tj-text tidak ditemukan di label.css')
  assert.match(rule, /(?:^|;)font-weight:700(?:;|$)/)
})
