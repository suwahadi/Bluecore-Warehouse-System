import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MONITOR_FORMULAS, MonitorBoard, MonitorLegend } from '@/app/monitor/monitor-board'
import { fetchMonitor, MONITOR_REFRESH_MS, MONITOR_TIMEOUT_MS, pollOutcome, updatedAtLabel } from '@/app/monitor/monitor-poll'
import type { MonitorStats } from '@/domain/po/overview'

const STATS: MonitorStats = { target: 10, targetDone: 5, targetBatch: 10, produksiPo: 1, packedToday: 2, ready: 3, packing: 1, siapJalan: 2, toShip: 3, backlog: 11, readyToday: 1 }

const board = (stats: MonitorStats): string => renderToStaticMarkup(createElement(MonitorBoard, { stats }))

test('lima cincin Monitor dengan judul dan keterangan prototipe', () => {
  const markup = board(STATS)
  for (const title of ['Target Hari Ini', 'Produksi', 'Packing', 'Siap jalan', 'Backlog']) assert.ok(markup.includes(`<h2>${title}</h2>`), title)
  for (const caption of [
    '<b>5 / 10</b> kardus Siap jalan/Terkirim',
    '<b>10 / 10</b> kardus target sudah label batch · 1 PO sedang diproduksi',
    '<b>2</b> selesai hari ini · 4 Siap packing + Dipacking',
    '<b>2 / 5</b> kardus Selesai packing sudah Siap jalan',
    '<b>1 / 11</b> kardus Siap jalan hari ini',
  ])
    assert.ok(markup.includes(caption), caption)
  assert.ok(markup.includes('aria-label="Target dan jumlah kardus per tahap"'))
})

test('target 0 menampilkan Tidak ada kardus deadline hari ini dan tanda pisah', () => {
  const markup = board({ ...STATS, target: 0, targetDone: 0, targetBatch: 0 })
  assert.ok(markup.includes('Tidak ada kardus deadline hari ini'))
  assert.ok(markup.includes('aria-label="Target hari ini: belum ada data"'))
  assert.ok(markup.includes('<strong aria-hidden="true">—</strong>'))
})

test('lingkaran memakai SVG 120 dengan busur pathLength 100, tanpa atribut style', () => {
  const markup = board(STATS)
  assert.ok(markup.includes('viewBox="0 0 120 120"'))
  assert.ok(markup.includes('pathLength="100"'))
  assert.ok(markup.includes('stroke-dasharray="50 100"'))
  assert.ok(!markup.includes('style='))
})

test('legenda berisi lima rumus verbatim', () => {
  assert.deepEqual(MONITOR_FORMULAS, [
    ['Target Hari Ini', ' = kardus Siap jalan/Terkirim ÷ kardus PO yang deadline-nya hari ini atau sudah lewat (belum Terkirim semua).'],
    ['Produksi', ' = kardus target yang label batch-nya sudah dicetak ÷ kardus target.'],
    ['Packing', ' = kardus selesai packing hari ini ÷ (Siap packing + Dipacking).'],
    ['Siap jalan', ' = kardus Siap jalan ÷ kardus Selesai packing.'],
    ['Backlog', ' = kardus Siap jalan hari ini ÷ kardus yang belum Siap jalan.'],
  ])
  const markup = renderToStaticMarkup(createElement(MonitorLegend))
  assert.ok(markup.includes('aria-label="Legenda rumus Monitor"'))
  assert.ok(markup.includes('aria-expanded="false"'))
})

test('pollOutcome: 2xx berisi angka Monitor ok, 2xx tanpa angka gagal, 401 sesi habis, lainnya gagal', () => {
  assert.equal(pollOutcome({ ok: true, status: 200, data: { producer: 'Cantiga', stats: STATS, at: '2026-11-18T03:05:00.000Z' } }), 'ok')
  for (const data of [null, '<html></html>', { producer: 'Cantiga', at: '2026-11-18T03:05:00.000Z' }, { producer: 'Cantiga', stats: null, at: '2026-11-18T03:05:00.000Z' }]) assert.equal(pollOutcome({ ok: true, status: 200, data }), 'error')
  assert.equal(pollOutcome({ ok: false, status: 401, data: null }), 'session')
  for (const status of [0, 403, 503]) assert.equal(pollOutcome({ ok: false, status, data: null }), 'error')
})

test('jam diperbarui memakai HH.mm Jakarta', () => {
  assert.equal(updatedAtLabel('2026-11-18T03:05:00.000Z'), '10.05')
})

test('banner peringatan memperkecil cincin kartu tahap supaya keterangan tidak keluar kartu', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/app/monitor/monitor.css'), 'utf8')
  assert.ok(css.includes('@media (min-width:1001px){.monitor.is-outbound:has(.mon-r33-error) .mon-r29-card{--ring:clamp(70px, calc(50dvh - 260px), 220px)}}'))
})

test('permintaan Monitor dibatasi waktu sebelum putaran berikutnya, dan yang dibatalkan dihitung gagal', async () => {
  assert.ok(MONITOR_TIMEOUT_MS > 0 && MONITOR_TIMEOUT_MS < MONITOR_REFRESH_MS)
  const original = globalThis.fetch
  const seen: Array<{ url: string; signal: AbortSignal | null | undefined }> = []
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), signal: init?.signal })
    throw new DOMException('The operation was aborted.', 'TimeoutError')
  }
  try {
    const result = await fetchMonitor()
    assert.equal(seen[0]?.url, '/api/v1/monitor')
    assert.ok(seen[0]?.signal instanceof AbortSignal)
    assert.equal(seen[0]?.signal?.aborted, false)
    assert.equal(pollOutcome(result), 'error')
  } finally {
    globalThis.fetch = original
  }
})

