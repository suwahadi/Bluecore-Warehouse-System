import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AUDIO_BITS_PER_SECOND, recordingFormat, VIDEO_BITS_PER_SECOND } from '@/app/packing/video-format'

const supporting =
  (...types: string[]) =>
  (type: string): boolean =>
    types.includes(type)

test('kios memilih MP4 H.264 dengan AAC bila browser mendukung, supaya jalan di iPhone', () => {
  const all = supporting('video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm')
  assert.deepEqual(recordingFormat(all, true), { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', container: 'mp4' })
  assert.deepEqual(recordingFormat(all, false), { mimeType: 'video/mp4;codecs=avc1', container: 'mp4' })
})

test('tanpa dukungan MP4 kios memakai WebM VP9, lalu WebM bawaan browser', () => {
  assert.deepEqual(recordingFormat(supporting('video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm'), true), { mimeType: 'video/webm;codecs=vp9,opus', container: 'webm' })
  assert.deepEqual(recordingFormat(supporting('video/webm;codecs=vp9'), false), { mimeType: 'video/webm;codecs=vp9', container: 'webm' })
  assert.deepEqual(recordingFormat(supporting('video/mp4;codecs=avc1'), true), { mimeType: 'video/webm', container: 'webm' })
  assert.deepEqual(recordingFormat(supporting(), true), { mimeType: 'video/webm', container: 'webm' })
})

test('bitrate rekaman 1 Mbit/s video dan 64 kbit/s audio', () => {
  assert.equal(VIDEO_BITS_PER_SECOND, 1_000_000)
  assert.equal(AUDIO_BITS_PER_SECOND, 64_000)
})
