import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BRAND_LOGO, Logo } from '@/components/logo'

const read = (file: string): string => readFileSync(path.join(process.cwd(), file), 'utf8')

const isWebp = (bytes: Buffer): boolean => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP'

test('logo memakai gambar PT Media Periklanan Indonesia dengan keterangan BLUECORE', () => {
  const markup = renderToStaticMarkup(createElement(Logo))
  assert.ok(markup.includes('<div class="brand brand-mpi ">'))
  assert.ok(markup.includes('<img class="brand-logo" src="/brand/mpi-logo.webp" alt="PT Media Periklanan Indonesia" width="720" height="417"/>'))
  assert.ok(markup.includes('<small>BLUECORE · PACKING WORKSPACE</small>'))
  assert.ok(!markup.includes('bluecore<'))
})

test('logo varian terang memakai gambar bertulisan putih untuk latar gelap', () => {
  const markup = renderToStaticMarkup(createElement(Logo, { light: true, label: 'SUPERADMIN' }))
  assert.ok(markup.includes('<div class="brand brand-mpi brand-light">'))
  assert.ok(markup.includes(`src="${BRAND_LOGO.light}"`))
  assert.ok(markup.includes('<small>BLUECORE · SUPERADMIN</small>'))
})

test('kedua gambar logo tersedia sebagai WebP di public/brand', () => {
  for (const src of [BRAND_LOGO.dark, BRAND_LOGO.light]) assert.ok(isWebp(readFileSync(path.join(process.cwd(), 'public', src))), `${src} bukan WebP`)
})

test('halaman login memakai teks branding MPI', () => {
  const login = read('src/app/login/login-screen.tsx')
  for (const text of ['OUTBOUND PACKING SYSTEM · BLUECORE', '© 2026 PT Media Periklanan Indonesia', 'Dipakai oleh Bluecore.']) assert.ok(login.includes(text), text)
  for (const text of ['BLUECORE PACKING WORKSPACE', '© 2026 Bluecore', 'Built for a better packing day.']) assert.ok(!login.includes(text), text)
})

test('tautan beranda sidebar bernama Beranda Packing System Bluecore', () => {
  assert.ok(read('src/components/workspace/workspace-shell.tsx').includes('aria-label="Beranda Packing System Bluecore"'))
})

test('gaya logo MPI dimuat root layout supaya berlaku di setiap halaman, termasuk 404', () => {
  assert.match(read('src/app/layout.tsx'), /import '\.\.\/components\/brand\.css'/)
  const css = read('src/components/brand.css')
  for (const selector of ['.brand.brand-mpi{', '.brand-mpi .brand-logo{', '.kiosk-header .brand-mpi{', 'html body .app-sidebar .brand.brand-mpi small']) assert.ok(css.includes(selector), selector)
})

test('gaya logo lama (kotak ikon, teks bluecore., dan ukuran keterangan lama) tidak tersisa di CSS', () => {
  const files = ['src/app/login/login.css', 'src/app/packing/packing.css', 'src/components/workspace/workspace.css', 'src/components/workspace/components.css', 'src/components/staff/staff-shell.css']
  for (const file of files) assert.doesNotMatch(read(file), /\.brand-mark\b|\.brand-dot\b|\.brand>span|\.brand small\{|\.staff-brand-link \.brand\b/, file)
})

test('logo adalah komponen klien, supaya gambar logo 404 tidak di-preload di setiap halaman', () => {
  assert.equal(read('src/components/logo.tsx').split(/\r?\n/)[0], "'use client'")
})

test('aset logo dan foto produk tidak melewati proxy, supaya halaman login tanpa sesi tetap memuat logo', async () => {
  const { config } = await import('@/proxy')
  const matcher = new RegExp(`^${config.matcher[0]?.source ?? ''}$`)
  for (const asset of ['/brand/mpi-logo.webp', '/brand/mpi-logo-light.webp', '/produk/8991002050020.webp', '/produk/belum-ada.svg']) assert.doesNotMatch(asset, matcher, asset)
  for (const page of ['/login', '/po', '/station', '/']) assert.match(page, matcher, page)
})

test('logo varian gelap berganti ke logo putih di tema Gelap dan Kontras, di kios maupun halaman 404', () => {
  const css = read('src/components/brand.css')
  assert.ok(css.includes(':is([data-theme=dark],[data-theme=contrast]) .brand-mpi:not(.brand-light) .brand-logo{content:url(/brand/mpi-logo-light.webp)}'))
  assert.ok(!css.includes('.kiosk-header .brand-mpi .brand-logo{content'))
})
