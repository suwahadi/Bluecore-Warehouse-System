import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProductPhoto } from '@/app/packing/product-photo'
import { PRODUCT_PHOTO_EANS, PRODUCT_PHOTO_PLACEHOLDER, productPhoto } from '@/domain/products/photos'
import { KIHK_PRODUCTS, LOGISTO_PRODUCTS } from '../support/logisto'

const PUBLIC_PRODUK = path.join(process.cwd(), 'public', 'produk')

const isWebp = (bytes: Buffer): boolean => bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP'

test('produk berfoto memakai foto mockup sesuai EAN-13', () => {
  assert.equal(productPhoto('8991002050020'), '/produk/8991002050020.webp')
  assert.equal(productPhoto('8992025050073'), '/produk/8992025050073.webp')
})

test('produk tanpa foto atau tanpa EAN memakai gambar FOTO BELUM ADA', () => {
  assert.equal(PRODUCT_PHOTO_PLACEHOLDER, '/produk/belum-ada.svg')
  assert.equal(productPhoto('8999999999999'), PRODUCT_PHOTO_PLACEHOLDER)
  assert.equal(productPhoto(null), PRODUCT_PHOTO_PLACEHOLDER)
  assert.equal(productPhoto(''), PRODUCT_PHOTO_PLACEHOLDER)
})

test('64 EAN berfoto dan setiap EAN berbentuk 13 digit', () => {
  assert.equal(PRODUCT_PHOTO_EANS.size, 64)
  for (const ean of PRODUCT_PHOTO_EANS) assert.match(ean, /^\d{13}$/)
})

test('setiap EAN berfoto punya file WebP, dan setiap file WebP terdaftar', () => {
  for (const ean of PRODUCT_PHOTO_EANS) assert.ok(isWebp(readFileSync(path.join(PUBLIC_PRODUK, `${ean}.webp`))), `${ean}.webp`)
  const files = readdirSync(PUBLIC_PRODUK).filter(file => file.endsWith('.webp'))
  assert.deepEqual(files.filter(file => !PRODUCT_PHOTO_EANS.has(file.replace(/\.webp$/, ''))), [])
  assert.equal(files.length, PRODUCT_PHOTO_EANS.size)
})

test('Kohiro Ikan Hias Kecil, Fishbond, GreenMed, dan Aquaseptic Logisto berfoto; Essen Logisto tanpa foto', () => {
  const photographed = [...KIHK_PRODUCTS, ...LOGISTO_PRODUCTS].filter(product => PRODUCT_PHOTO_EANS.has(product.ean13))
  assert.deepEqual([...new Set(photographed.map(product => product.code))], ['KIHK', 'FB', 'GM', 'AQS'])
  assert.equal(photographed.length, 10)
})

test('gambar pengganti bertuliskan FOTO BELUM ADA', () => {
  assert.match(readFileSync(path.join(PUBLIC_PRODUK, 'belum-ada.svg'), 'utf8'), /FOTO BELUM ADA/)
})

test('foto produk di kios memakai alt dengan nama produk', () => {
  const markup = renderToStaticMarkup(createElement(ProductPhoto, { ean13: '8991002050020', name: 'Probiomax 500 ml' }))
  assert.ok(markup.includes('class="pk-product-photo"'))
  assert.ok(markup.includes('src="/produk/8991002050020.webp"'))
  assert.ok(markup.includes('alt="Foto Probiomax 500 ml"'))
  assert.ok(markup.includes('width="400" height="400"'))
})

test('foto produk tanpa EAN berfoto menampilkan gambar pengganti', () => {
  const markup = renderToStaticMarkup(createElement(ProductPhoto, { ean13: null, name: 'Produk baru 10 gr' }))
  assert.ok(markup.includes(`src="${PRODUCT_PHOTO_PLACEHOLDER}"`))
})

test('foto produk di panel scan kios berukuran tetap dan utuh, lebih kecil di layar sampai 1500 px', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/app/packing/packing-adjust.css'), 'utf8')
  const base = css.match(/(?:^|\})\.kiosk-v1 \.scan-instruction \.pk-product-photo\{([^}]*)\}/m)?.[1] ?? ''
  for (const declaration of ['width:112px', 'height:112px', 'object-fit:contain', 'flex-shrink:0']) assert.ok(base.split(';').includes(declaration), declaration)
  assert.match(css, /@media \(max-width:1500px\)\{\.kiosk-v1 \.scan-instruction \.pk-product-photo\{width:88px;height:88px\}\}/)
})
