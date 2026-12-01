import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extendIdle, openSessionWindow, sessionIsLive, stepUpIsFresh, stepUpUntil, touchIsDue } from '@/domain/session-policy'

const policy = { idleMinutes: 30, absoluteHours: 12, stepUpMinutes: 5 }
const at = (iso: string) => new Date(iso)

test('sesi baru berakhir 30 menit tanpa aktivitas atau 12 jam sejak masuk', () => {
  const window = openSessionWindow(at('2026-11-25T03:00:00Z'), policy)
  assert.equal(window.idleExpiresAt.toISOString(), '2026-11-25T03:30:00.000Z')
  assert.equal(window.absoluteExpiresAt.toISOString(), '2026-11-25T15:00:00.000Z')
})

test('perpanjangan karena aktivitas tidak melewati batas mutlak', () => {
  const absolute = at('2026-11-25T15:00:00Z')
  assert.equal(extendIdle(at('2026-11-25T10:00:00Z'), absolute, policy).toISOString(), '2026-11-25T10:30:00.000Z')
  assert.equal(extendIdle(at('2026-11-25T14:50:00Z'), absolute, policy).toISOString(), '2026-11-25T15:00:00.000Z')
})

test('sesi mati setelah batas tidak aktif, batas mutlak, atau dicabut', () => {
  const window = { idleExpiresAt: at('2026-11-25T03:30:00Z'), absoluteExpiresAt: at('2026-11-25T15:00:00Z'), revokedAt: null }
  assert.equal(sessionIsLive(window, at('2026-11-25T03:29:59Z')), true)
  assert.equal(sessionIsLive(window, at('2026-11-25T03:30:00Z')), false)
  assert.equal(sessionIsLive({ ...window, idleExpiresAt: at('2026-11-25T16:00:00Z') }, at('2026-11-25T15:00:00Z')), false)
  assert.equal(sessionIsLive({ ...window, revokedAt: at('2026-11-25T03:10:00Z') }, at('2026-11-25T03:11:00Z')), false)
})

test('aktivitas terakhir dicatat paling sering sekali per menit', () => {
  assert.equal(touchIsDue(at('2026-11-25T03:00:00Z'), at('2026-11-25T03:00:59Z')), false)
  assert.equal(touchIsDue(at('2026-11-25T03:00:00Z'), at('2026-11-25T03:01:00Z')), true)
})

test('konfirmasi password membuka aksi sensitif selama 5 menit, tidak melewati batas mutlak sesi', () => {
  const until = stepUpUntil(at('2026-11-25T03:00:00Z'), policy, at('2026-11-25T15:00:00Z'))
  assert.equal(until.toISOString(), '2026-11-25T03:05:00.000Z')
  assert.equal(stepUpIsFresh(until, at('2026-11-25T03:04:59Z')), true)
  assert.equal(stepUpIsFresh(until, at('2026-11-25T03:05:00Z')), false)
  assert.equal(stepUpIsFresh(null, at('2026-11-25T03:00:00Z')), false)
  assert.equal(stepUpUntil(at('2026-11-25T14:58:00Z'), policy, at('2026-11-25T15:00:00Z')).toISOString(), '2026-11-25T15:00:00.000Z')
})
