import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextTheme, parseTheme, themeCookie } from '@/lib/theme'

test('tombol tema berputar terang, gelap, kontras, lalu kembali terang', () => {
  assert.equal(nextTheme('light'), 'dark')
  assert.equal(nextTheme('dark'), 'contrast')
  assert.equal(nextTheme('contrast'), 'light')
})

test('nilai cookie yang tidak dikenal dibaca sebagai tema terang', () => {
  assert.equal(parseTheme('dark'), 'dark')
  assert.equal(parseTheme('contrast'), 'contrast')
  assert.equal(parseTheme(undefined), 'light')
  assert.equal(parseTheme('sepia'), 'light')
})

test('cookie tema berlaku untuk seluruh situs selama setahun', () => {
  assert.equal(themeCookie('dark'), 'bluecore-theme=dark; path=/; max-age=31536000; samesite=lax')
})
