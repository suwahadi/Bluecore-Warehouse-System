import { test } from 'node:test'
import assert from 'node:assert/strict'
import { db } from '@/server/db/client'
import { hitRateWindow, readRateWindow } from '@/server/rate-limit'
import { useTestDatabase } from './harness'

useTestDatabase()

const WINDOW_SECONDS = 300
const start = new Date('2026-12-05T03:00:00.000Z')
const later = (seconds: number) => new Date(start.getTime() + seconds * 1000)

test('jendela batas yang sudah lewat mulai lagi dari satu percobaan', async () => {
  for (let index = 0; index < 21; index++) await hitRateWindow(db(), 'login:ip:uji', WINDOW_SECONDS, later(index))
  assert.equal((await readRateWindow(db(), 'login:ip:uji', WINDOW_SECONDS, later(30))).count, 21)
  const fresh = await hitRateWindow(db(), 'login:ip:uji', WINDOW_SECONDS, later(WINDOW_SECONDS + 60))
  assert.deepEqual(fresh, { count: 1, retryAfterSeconds: WINDOW_SECONDS })
  const next = await hitRateWindow(db(), 'login:ip:uji', WINDOW_SECONDS, later(WINDOW_SECONDS + 90))
  assert.deepEqual(next, { count: 2, retryAfterSeconds: WINDOW_SECONDS - 30 })
})
