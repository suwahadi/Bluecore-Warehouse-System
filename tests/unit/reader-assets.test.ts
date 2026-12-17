import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadGlyphReference } from '@/app/pengiriman/glyph-fonts'
import { withRetry } from '@/app/pengiriman/reader-assets'
import { liberationFonts } from '../support/drawn-font-pdf'

const flaky = (failures: number) => {
  let calls = 0
  const task = async () => {
    calls += 1
    if (calls <= failures) throw new Error(`putus ${calls}`)
    return 'isi'
  }
  return { task, calls: () => calls }
}

test('unduhan pembaca yang putus diulang sampai berhasil', async () => {
  const { task, calls } = flaky(2)
  assert.equal(await withRetry(task, [0, 0]), 'isi')
  assert.equal(calls(), 3)
})

test('unduhan yang langsung berhasil tidak diulang', async () => {
  const { task, calls } = flaky(0)
  assert.equal(await withRetry(task, [0, 0]), 'isi')
  assert.equal(calls(), 1)
})

test('unduhan yang terus putus berhenti setelah jatah ulang habis dengan galat terakhir', async () => {
  const { task, calls } = flaky(9)
  await assert.rejects(withRetry(task, [0, 0]), { message: 'putus 3' })
  assert.equal(calls(), 3)
})

test('acuan bentuk huruf tetap termuat walau unduhan pertama tiap berkas putus atau dibalas galat server', async t => {
  const [regular, bold] = liberationFonts()
  const seen = new Map<string, number>()
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const attempt = (seen.get(url) ?? 0) + 1
    seen.set(url, attempt)
    if (attempt === 1 && url.includes('Regular')) throw new TypeError('Failed to fetch')
    if (attempt === 1) return new Response('', { status: 502 })
    return new Response(new Uint8Array((url.includes('Bold') ? bold : regular) ?? []))
  })
  const reference = await loadGlyphReference()
  assert.ok(reference.length > 150)
  assert.deepEqual(Object.fromEntries(seen), {
    '/ocr/pdf/standard_fonts/LiberationSans-Regular.ttf': 2,
    '/ocr/pdf/standard_fonts/LiberationSans-Bold.ttf': 2,
  })
})
