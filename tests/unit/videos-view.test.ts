import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { archiveColumns } from '@/app/videos/video-columns'
import { HoldControl, PlayerArea, StatusTags } from '@/app/videos/recording-parts'
import { durationLabel, inputLabel, playerMessage, recordedAtLabel, recordingIssueText } from '@/domain/recordings/format'
import { RECORDING_STATUS_LABEL, RECORDING_STATUSES } from '@/domain/recordings/rules'
import type { RecordingDetail, RecordingListItem } from '@/server/services/recording-archive-service'

const ITEM: RecordingListItem = {
  id: 'r1',
  producer: 'Cantiga',
  number: 'PO.001/CNTG/FLEXO/2026',
  product: 'Probiomax',
  variant: '500 ml',
  cartonIndex: 2,
  cartonTotal: 25,
  cartonCode: 'CNTG-26-0001-002',
  startedAt: '2026-11-18T03:05:00.000Z',
  durationMs: 95_000,
  packer: 'Staf Satu',
  station: 'ST-01',
  typedInputs: 0,
  status: 'tersimpan',
  cancelled: false,
  held: false,
  issue: 1,
  rejected: null,
}

const DETAIL: RecordingDetail = {
  ...ITEM,
  bytes: 5_242_880,
  sha256: 'a'.repeat(64),
  deviceName: 'PC Packing Depan',
  audio: false,
  scanned: 15,
  wrongScans: 1,
  weightGrams: 12550,
  weightCheck: 'sesuai',
  markers: [{ at: 1500, text: 'Scan produk' }],
  items: [{ product: 'Probiomax', variant: '500 ml', bn: 'B2611171', ed: '17/11/28', qty: 15, scanned: 15 }],
  cancellation: null,
  hold: null,
  uploadedAt: '2026-11-18T03:10:00.000Z',
  purgedAt: null,
  canReleaseHold: false,
}

const render = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node))

const noop = (): void => undefined

test('kolom arsip sesuai prototipe', () => {
  assert.deepEqual(
    archiveColumns(false).map(column => column.label),
    ['Nomor PO · Produk · Kardus', 'Waktu rekam', 'Packer / stasiun', 'Durasi', 'Input', 'Status'],
  )
  assert.deepEqual(
    archiveColumns(true).map(column => column.label),
    ['Nomor PO · Produk · Kardus', 'Produsen', 'Waktu rekam', 'Packer / stasiun', 'Durasi', 'Input', 'Status'],
  )
  const [play] = archiveColumns(false)
  const markup = render(play!.cell(ITEM, noop))
  assert.match(markup, /aria-label="Putar rekaman PO.001\/CNTG\/FLEXO\/2026 · Kardus 2\/25"/)
  assert.match(markup, /Probiomax/)
  assert.match(markup, /CNTG-26-0001-002/)
})

test('waktu, durasi, dan input dibaca dalam WIB dan menit', () => {
  assert.equal(recordedAtLabel('2026-11-18T03:05:00.000Z'), '18 Nov 2026 10.05')
  assert.equal(recordedAtLabel('2026-11-18T17:30:00.000Z'), '19 Nov 2026 00.30')
  assert.equal(durationLabel(95_000), '1:35')
  assert.equal(durationLabel(3_601_000), '60:01')
  assert.equal(inputLabel(2), 'Ketik manual × 2')
  assert.equal(inputLabel(0), 'Scanner')
  assert.equal(inputLabel(null), 'Tidak tercatat')
})

test('status dan tanda dibaca jelas', () => {
  for (const status of RECORDING_STATUSES) assert.match(render(createElement(StatusTags, { item: { ...ITEM, status } })), new RegExp(RECORDING_STATUS_LABEL[status].replace(/[()]/g, '\\$&')))
  const tagged = render(createElement(StatusTags, { item: { ...ITEM, status: 'menunggu', cancelled: true, held: true } }))
  assert.match(tagged, /Dibatalkan/)
  assert.match(tagged, /Legal hold/)
  const plain = render(createElement(StatusTags, { item: ITEM }))
  assert.doesNotMatch(plain, /Dibatalkan|Legal hold/)
})

test('laci: pemutar hanya untuk rekaman tersimpan, selain itu pesan keadaan', () => {
  assert.equal(playerMessage({ ...DETAIL, status: 'menunggu' }), 'Video belum diunggah dari stasiun ST-01.')
  assert.equal(playerMessage({ ...DETAIL, status: 'terlalu-besar' }), 'Video lebih dari 2 GB sehingga tidak diunggah. File ada di folder rekaman stasiun ST-01.')
  assert.equal(playerMessage({ ...DETAIL, status: 'terhapus', purgedAt: '2027-03-04T02:00:00.000Z' }), 'Video terhapus 4 Mar 2027 karena melewati masa simpan 90 hari.')
  assert.equal(playerMessage({ ...DETAIL, status: 'tidak-diunggah' }), 'Video tidak diunggah dan masa simpan 90 hari sudah lewat. File mungkin masih ada di folder rekaman stasiun ST-01.')
  assert.equal(playerMessage(DETAIL), null)
  const waiting = render(createElement(PlayerArea, { detail: { ...DETAIL, status: 'menunggu' }, src: null, error: null, onVideo: noop }))
  assert.match(waiting, /Video belum diunggah dari stasiun ST-01\./)
  assert.doesNotMatch(waiting, /<video/)
  const playing = render(createElement(PlayerArea, { detail: DETAIL, src: '/api/v1/recordings/r1/file', error: null, onVideo: noop }))
  assert.match(playing, /<video[^>]*src="\/api\/v1\/recordings\/r1\/file"/)
  for (const speed of ['0,5×', '1×', '1,5×', '2×']) assert.ok(playing.includes(`>${speed}</option>`), speed)
})

test('tanpa tautan unduh', () => {
  const playing = render(createElement(PlayerArea, { detail: DETAIL, src: '/api/v1/recordings/r1/file', error: null, onVideo: noop }))
  assert.match(playing, /nodownload/)
  assert.doesNotMatch(playing, /\sdownload(=|\s|>)/)
  assert.doesNotMatch(playing, /<a\s/)
})

test('tombol hold nonaktif untuk Admin pada tanda Superadmin', () => {
  const superadminMark = { ...DETAIL, held: true, hold: { by: 'Superadmin', role: 'superadmin' as const, at: '2026-11-20T03:00:00.000Z' }, canReleaseHold: false }
  const locked = render(createElement(HoldControl, { detail: superadminMark, busy: false, onToggle: noop }))
  assert.match(locked, /disabled=""/)
  assert.match(locked, /Ditandai Superadmin/)
  const releasable = render(createElement(HoldControl, { detail: { ...superadminMark, canReleaseHold: true }, busy: false, onToggle: noop }))
  assert.match(releasable, /Rekaman ditandai/)
  assert.doesNotMatch(releasable, /disabled=""/)
  const open = render(createElement(HoldControl, { detail: DETAIL, busy: false, onToggle: noop }))
  assert.match(open, /Tandai rekaman/)
  assert.match(open, /Penanda di aplikasi untuk rekaman yang ingin disimpan\. Bukan salinan cadangan\./)
  assert.match(open, /Video bertanda tidak ikut terhapus setelah 90 hari\./)
  assert.equal(render(createElement(HoldControl, { detail: { ...DETAIL, status: 'terhapus', purgedAt: '2027-03-04T02:00:00.000Z' }, busy: false, onToggle: noop })), '')
})

test('terbitan yang di-reject disebut di daftar dan tidak menyebut sisa waktu simpan', () => {
  const [play] = archiveColumns(false)
  const rejected = { reason: 'barang ditarik', at: '2026-11-20T03:00:00.000Z' }
  assert.match(render(play!.cell({ ...ITEM, rejected }, noop)), /Terbitan ke-1 · sudah di-reject/)
  assert.match(render(play!.cell({ ...ITEM, issue: 2 }, noop)), /Terbitan ke-2</)
  assert.doesNotMatch(render(play!.cell(ITEM, noop)), /Terbitan/)
  assert.equal(recordingIssueText({ issue: 2, rejected }), 'Terbitan ke-2 · sudah di-reject')
  const hold = render(createElement(HoldControl, { detail: { ...DETAIL, rejected }, busy: false, onToggle: noop }))
  assert.match(hold, /Video PO yang di-reject disimpan terus\./)
  assert.doesNotMatch(hold, /90 hari/)
})
