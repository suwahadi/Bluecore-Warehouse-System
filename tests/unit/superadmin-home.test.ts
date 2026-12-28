import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProducerCard } from '@/app/superadmin-home-parts'
import { hiddenProducersOf, visibilityLabel } from '@/app/superadmin-home-logic'
import { pendingByProducer, requestsFor, type ReprintView } from '@/domain/po/reprint'
import type { HomeCard } from '@/server/services/superadmin-home-service'

const CARD: HomeCard = { id: 'p1', name: 'Cantiga', poCount: 102, admins: 1, staff: 5, products: 28, ordered: 47724, cartonsDone: 4, cartonsTotal: 1190, cartonsShipped: 0, lastPacked: '2026-12-04T09:25:00.000Z' }

const request = (producer: string, status: ReprintView['status'], id: string): ReprintView => ({
  id,
  kind: 'label',
  poId: 'po1',
  number: 'PO.001/CNTG/FLEXO/2026',
  producer,
  label: 'Kardus 1',
  cartons: [1],
  used: [],
  pending: [],
  reason: 'label rusak',
  by: 'Admin Cantiga',
  at: '2026-12-04T09:25:00.000Z',
  status,
  decidedBy: null,
  decidedAt: null,
  note: null,
  shipmentId: null,
  version: 1,
})

const noop = (): void => undefined

test('produsen tersembunyi dari localStorage hanya menerima daftar teks', () => {
  assert.deepEqual(hiddenProducersOf(['a', 1, 'b']), ['a', 'b'])
  for (const stored of ['x', null, {}, 3]) assert.deepEqual(hiddenProducersOf(stored), [])
})

test('label Tampilan produsen hanya menghitung produsen yang ada', () => {
  assert.equal(visibilityLabel(['a', 'b', 'c'], []), 'Tampilan produsen')
  assert.equal(visibilityLabel(['a', 'b', 'c'], ['b', 'zz']), 'Tampilan produsen (2/3)')
  assert.equal(visibilityLabel(['a'], ['zz']), 'Tampilan produsen')
})

test('pengajuan menunggu per produsen dan saringan dialog', () => {
  const items = [request('Cantiga', 'menunggu', 'r1'), request('Cantiga', 'menunggu', 'r2'), request('Cantiga', 'disetujui', 'r3'), request('Tiga Berkah', 'menunggu', 'r4')]
  assert.deepEqual([...pendingByProducer(items)], [
    ['Cantiga', 2],
    ['Tiga Berkah', 1],
  ])
  assert.deepEqual(requestsFor(items, 'Cantiga').map(item => item.id), ['r1', 'r2', 'r3'])
  assert.deepEqual(requestsFor(items, '').map(item => item.id), ['r1', 'r2', 'r3', 'r4'])
})

test('kartu produsen: akun, empat angka, terakhir dipacking, Lihat stok, lencana pengajuan', () => {
  const html = renderToStaticMarkup(createElement(ProducerCard, { card: CARD, pending: 2, onRequests: noop }))
  for (const text of [
    '<h2>Cantiga</h2>',
    '102 PO · 1 admin · 5 staf aktif',
    '<dt>Produk dari PO</dt><dd>28</dd>',
    '<dt>Dipesan (pcs)</dt><dd>47.724</dd>',
    '<dt>Kardus selesai</dt><dd>4 / 1.190</dd>',
    '<dt>Kardus terkirim</dt><dd>0</dd>',
    'Terakhir dipacking: 4 Des 2026, 16.25',
    'href="/produsen?produsen=p1"',
    'Lihat stok',
    'aria-label="2 pengajuan dari Admin Cantiga"',
  ])
    assert.ok(html.includes(text), text)
  const quiet = renderToStaticMarkup(createElement(ProducerCard, { card: { ...CARD, lastPacked: null }, pending: 0, onRequests: noop }))
  assert.equal(quiet.includes('req-card-badge'), false)
  assert.ok(quiet.includes('Terakhir dipacking: Belum ada'))
})

test('kartu produsen tanpa PO tidak menautkan Lihat stok', () => {
  const html = renderToStaticMarkup(createElement(ProducerCard, { card: { ...CARD, poCount: 0, products: 0, ordered: 0, cartonsDone: 0, cartonsTotal: 0, lastPacked: null }, pending: 0, onRequests: noop }))
  assert.equal(html.includes('href="/produsen'), false)
  assert.equal(html.includes('Lihat stok'), false)
  assert.ok(html.includes('Belum ada PO'))
})

test('beranda Superadmin memakai kartu produsen, bukan identitas sesi', () => {
  const page = readFileSync(path.join(process.cwd(), 'src/app/page.tsx'), 'utf8')
  for (const text of ['<SuperadminHome', 'superadminHome(session)', "pendingReprints(session, 'menunggu')", "import './superadmin-home.css'"]) assert.ok(page.includes(text), text)
  assert.equal(page.includes('SessionFacts'), false)
})
