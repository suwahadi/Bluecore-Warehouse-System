import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canUpload, parseByteRange, RECORDING_MAX_BYTES, recordingKey, recordingMime, recordingStatus, retentionExpired, wibDayBounds, type RecordingState } from '@/domain/recordings/rules'

const NOW = new Date('2026-12-05T00:00:00Z')
const RECENT = new Date('2026-12-01T00:00:00Z')
const OLD = new Date('2026-08-01T00:00:00Z')

const state = (overrides: Partial<RecordingState>): RecordingState => ({ storageKey: null, purgedAt: null, bytes: 2048, startedAt: RECENT, heldAt: null, kept: false, ...overrides })

const CASES: Array<[RecordingState, string, boolean]> = [
  [state({ storageKey: 'k' }), 'tersimpan', false],
  [state({ storageKey: 'k', purgedAt: NOW }), 'terhapus', false],
  [state({ bytes: RECORDING_MAX_BYTES + 1 }), 'terlalu-besar', false],
  [state({ startedAt: OLD }), 'tidak-diunggah', false],
  [state({ startedAt: OLD, heldAt: RECENT }), 'menunggu', true],
  [state({ startedAt: OLD, kept: true }), 'menunggu', true],
  [state({}), 'menunggu', true],
]

test('kunci objek memakai kode produsen dan bulan WIB', () => {
  assert.equal(recordingKey('CNTG', 'r1', new Date('2026-11-30T17:30:00Z')), 'CNTG/2026-12/r1.webm')
  assert.equal(recordingKey('CNTG', 'r1', new Date('2026-11-30T16:59:00Z')), 'CNTG/2026-11/r1.webm')
})

test('masa simpan 90 hari dihitung dari waktu rekam', () => {
  const started = new Date('2026-09-01T00:00:00Z')
  assert.equal(retentionExpired(started, new Date('2026-11-30T00:00:00Z')), false)
  assert.equal(retentionExpired(started, new Date('2026-11-30T00:00:01Z')), true)
})

test('status rekaman', () => {
  assert.deepEqual(
    CASES.map(([item]) => recordingStatus(item, NOW)),
    CASES.map(([, status]) => status),
  )
})

test('rekaman yang belum diunggah tetapi lewat masa simpan tanpa hold tidak bisa diunggah', () => {
  assert.deepEqual(
    CASES.map(([item]) => canUpload(item, NOW)),
    CASES.map(([, , allowed]) => allowed),
  )
})

test('batas hari WIB', () => {
  assert.deepEqual(wibDayBounds('2026-11-19'), { start: new Date('2026-11-18T17:00:00.000Z'), end: new Date('2026-11-19T17:00:00.000Z') })
})

test('rentang byte untuk lompat waktu video', () => {
  assert.equal(parseByteRange(null, 2048), null)
  assert.deepEqual(parseByteRange('bytes=0-', 2048), { start: 0, end: 2047 })
  assert.deepEqual(parseByteRange('bytes=100-199', 2048), { start: 100, end: 199 })
  assert.deepEqual(parseByteRange('bytes=2000-9999', 2048), { start: 2000, end: 2047 })
  assert.deepEqual(parseByteRange('bytes=-100', 2048), { start: 1948, end: 2047 })
  assert.deepEqual(parseByteRange('bytes=-5000', 2048), { start: 0, end: 2047 })
  assert.equal(parseByteRange('bytes=5-2', 2048), null)
  assert.equal(parseByteRange('bytes=0-1,5-6', 2048), null)
  assert.equal(parseByteRange('items=0-1', 2048), null)
  assert.equal(parseByteRange('bytes=-', 2048), null)
  assert.equal(parseByteRange('bytes=2048-', 2048), 'unsatisfiable')
  assert.equal(parseByteRange('bytes=-0', 2048), 'unsatisfiable')
})

test('kunci objek memakai ekstensi container, dan MIME dibaca dari ekstensi kunci', () => {
  assert.equal(recordingKey('CNTG', 'r1', new Date('2026-12-11T06:04:04Z'), 'mp4'), 'CNTG/2026-12/r1.mp4')
  assert.equal(recordingKey('CNTG', 'r1', new Date('2026-12-11T06:04:04Z'), 'webm'), 'CNTG/2026-12/r1.webm')
  assert.equal(recordingMime('CNTG/2026-12/r1.mp4'), 'video/mp4')
  assert.equal(recordingMime('CNTG/2026-12/r1.MP4'), 'video/mp4')
  assert.equal(recordingMime('CNTG/2026-12/r1.webm'), 'video/webm')
  assert.equal(recordingMime('CNTG/2026-12/r1'), 'video/webm')
})
