import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SopArticle } from '@/components/sop/sop-article'
import { SopInline } from '@/components/sop/sop-inline'
import { SopPageButton } from '@/components/sop/sop-page-button'
import { SopPicker } from '@/components/sop/sop-picker'
import { sopOf, sopsForRole, type SopBundle, type SopId } from '@/domain/sop/catalog'
import type { SopCartonRow } from '@/domain/sop/sop-table'

const html = (node: ReactElement) => renderToStaticMarkup(node)
const CARTONS: SopCartonRow[] = [
  { package: 'Botol Agro', size: '500 ml', box: 'Kardus L', perBox: 12, layout: '3 × 5', layer: '2', partition: '1' },
  { package: 'Botol Tetes', size: '15 ml', box: 'Kardus L', perBox: 270, layout: '', layer: '', partition: '' },
]
const bundle = (sopIds: SopId[]): SopBundle => ({ sopIds, cartons: [], showDiffers: false })

test('artikel SOP Packing Kardus memuat tabel 03B, selisih untuk Superadmin, tautan, dan revisi', () => {
  const page = html(createElement(SopArticle, { sop: sopOf('sop-karton'), cartons: CARTONS, showDiffers: true, heading: 'h2' }))
  for (const text of ['<h2>SOP Packing Kardus</h2>', 'aria-label="Tabel susunan kardus"', '<th scope="row">Botol Agro 500 ml</th>', '<strong>12</strong><small class="sop-differs">SOP: 15 per Kardus L</small>', 'Layer: 2. Sekat: 1', '<h4>Sebelum mulai</h4>', 'Ringkasan dari dokumen revisi 19 Nov 2026.', 'target="_blank"', 'rel="noreferrer"', 'Lihat dokumen']) assert.ok(page.includes(text), text)
  assert.equal((page.match(/<td>—<\/td>/g) ?? []).length, 2)
})

test('tanpa 03B tabel diganti pesan, dan Admin tidak melihat selisih', () => {
  assert.ok(html(createElement(SopArticle, { sop: sopOf('sop-karton'), cartons: [], showDiffers: true, heading: 'h2' })).includes('Standar Kardus 03B belum diimpor.'))
  assert.ok(!html(createElement(SopArticle, { sop: sopOf('sop-karton'), cartons: CARTONS, showDiffers: false, heading: 'h2' })).includes('sop-differs'))
})

test('SOP yang belum siap hanya judul dan ringkasan', () => {
  const page = html(createElement(SopArticle, { sop: sopOf('sop-kirim'), cartons: CARTONS, showDiffers: true, heading: 'h3' }))
  assert.ok(page.includes('<h3>SOP Pengiriman</h3>'))
  for (const text of ['<footer', 'Lihat dokumen', '<section', 'Tabel susunan kardus']) assert.ok(!page.includes(text), text)
})

test('pemilih menandai satu SOP terpilih dan SOP yang belum ada', () => {
  const page = html(createElement(SopPicker, { sops: sopsForRole('superadmin'), value: 'sop-bn', onChange: () => undefined }))
  assert.ok(page.includes('aria-label="Pilih SOP"'))
  assert.equal((page.match(/aria-pressed="true"/g) ?? []).length, 1)
  assert.ok(page.includes('SOP Pengiriman<small>Belum ada</small>'))
})

test('tombol SOP laman ini menyebut jumlah dokumen dan hilang bila tidak ada SOP', () => {
  const page = html(createElement(SopPageButton, { bundle: bundle(['sop-karton', 'sop-bn', 'sop-label']) }))
  assert.ok(page.includes('aria-label="SOP laman ini, 3 dokumen"'))
  assert.ok(page.includes('SOP laman ini</button>'))
  assert.equal(html(createElement(SopPageButton, { bundle: bundle([]) })), '')
})

test('SOP di panduan kios terlipat per judul dengan heading h3', () => {
  const page = html(createElement(SopInline, { bundle: bundle(['sop-label']) }))
  assert.ok(page.startsWith('<div class="sop-inline"><details><summary>SOP Cetak Label Bluecore</summary>'))
  assert.ok(page.includes('<h3>SOP Cetak Label Bluecore</h3>'))
  assert.equal(html(createElement(SopInline, { bundle: bundle([]) })), '')
})
