import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FINALIZE_MAX_BYTES, FINALIZE_TIMEOUT_MS, finalizeVideo, settleWithin } from '@/app/packing/finalize-video'
import { bytesOf, fragmentedMp4, offsetOf, packetsOf, webmWithoutIndex, withBrokenFragment } from '../support/video-fixtures'

const DURATION = '4489'
const SEEK_HEAD = '114d9b74'
const CUES = '1c53bb6b'
const HEADER = 512

test('WebM dari kios tanpa durasi disusun ulang menjadi ber-durasi dan ber-indeks tanpa mengubah paket', async () => {
  const raw = await webmWithoutIndex()
  const rawBytes = await bytesOf(raw)
  assert.equal(offsetOf(rawBytes, DURATION, HEADER), -1)
  assert.equal(offsetOf(rawBytes, SEEK_HEAD, HEADER), -1)
  const finished = await finalizeVideo(raw, 'webm')
  const bytes = await bytesOf(finished)
  assert.equal(finished.type, 'video/webm')
  assert.ok(offsetOf(bytes, DURATION, HEADER) >= 0)
  assert.ok(offsetOf(bytes, SEEK_HEAD, HEADER) >= 0)
  assert.ok(offsetOf(bytes, CUES) >= 0)
  assert.deepEqual(await packetsOf(finished), await packetsOf(raw))
  assert.deepEqual(await packetsOf(finished), ['video:vp9:90@0.000', 'audio:opus:90@0.016'])
})

test('MP4 terfragmentasi dari kios disusun ulang menjadi MP4 fast start tanpa mengubah paket', async () => {
  const raw = await fragmentedMp4()
  assert.ok(offsetOf(await bytesOf(raw), '6d6f6f66') >= 0)
  const finished = await finalizeVideo(raw, 'mp4')
  const bytes = await bytesOf(finished)
  assert.equal(finished.type, 'video/mp4')
  const moov = offsetOf(bytes, '6d6f6f76')
  assert.ok(moov >= 0 && moov < offsetOf(bytes, '6d646174'), String(moov))
  assert.equal(offsetOf(bytes, '6d6f6f66'), -1)
  assert.deepEqual(await packetsOf(finished), await packetsOf(raw))
})

test('file yang tidak bisa disusun ulang tetap dipakai apa adanya', async () => {
  const broken = new Blob(['bukan video'], { type: 'video/mp4' })
  assert.equal(await finalizeVideo(broken, 'mp4'), broken)
  const empty = new Blob([], { type: 'video/webm' })
  assert.equal(await finalizeVideo(empty, 'webm'), empty)
})

test('file di atas 200 MiB dikembalikan apa adanya tanpa dibaca', async () => {
  assert.equal(FINALIZE_MAX_BYTES, 200 * 1024 ** 2)
  const unread = () => {
    throw new Error('isi file tidak boleh dibaca')
  }
  const huge = Object.defineProperties(new Blob([], { type: 'video/mp4' }), { size: { value: FINALIZE_MAX_BYTES + 1 }, slice: { value: unread }, stream: { value: unread }, arrayBuffer: { value: unread } })
  assert.equal(await finalizeVideo(huge, 'mp4'), huge)
})

test('fragmen rusak di tengah: rekaman asli dipakai, bukan hasil yang terpotong', async () => {
  const broken = await withBrokenFragment(await fragmentedMp4())
  assert.equal(await finalizeVideo(broken, 'mp4'), broken)
})

test('penyusunan yang tidak selesai dalam batas waktu memakai rekaman asli', async () => {
  assert.equal(FINALIZE_TIMEOUT_MS, 20_000)
  assert.equal(await settleWithin(new Promise<string>(() => undefined), 10, 'asli'), 'asli')
  assert.equal(await settleWithin(Promise.resolve('hasil'), 1000, 'asli'), 'hasil')
})
