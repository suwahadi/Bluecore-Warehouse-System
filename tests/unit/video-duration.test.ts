import { test } from 'node:test'
import assert from 'node:assert/strict'
import { settleDuration } from '@/app/videos/video-duration'

class FakeVideo extends EventTarget {
  duration = Number.POSITIVE_INFINITY
  currentTime = 0

  reveal(duration: number): void {
    this.duration = duration
    this.dispatchEvent(new Event('durationchange'))
  }
}

test('rekaman WebM tanpa durasi dilompatkan ke ujung, lalu kembali ke awal begitu durasinya diketahui', () => {
  const video = new FakeVideo()
  settleDuration(video)
  assert.equal(video.currentTime, Number.MAX_SAFE_INTEGER)
  video.reveal(Number.POSITIVE_INFINITY)
  assert.equal(video.currentTime, Number.MAX_SAFE_INTEGER)
  video.reveal(23)
  assert.equal(video.currentTime, 0)
  video.currentTime = 7
  video.reveal(24)
  assert.equal(video.currentTime, 7)
})

test('rekaman yang durasinya sudah diketahui tidak dilompatkan', () => {
  const video = new FakeVideo()
  video.duration = 23
  video.currentTime = 4
  settleDuration(video)
  assert.equal(video.currentTime, 4)
})
