import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { routeKey, typedByHand, type KeyContext } from '@/app/packing/scanner-keys'
import { retryable } from '@/lib/api-client'

const base: KeyContext = { key: '1', ctrl: false, buffer: '', inField: false, dialogOpen: false, cartonOpen: true, saving: false }

test('scanner: karakter masuk buffer, Enter dengan buffer menjadi scan', () => {
  assert.equal(routeKey(base).kind, 'append')
  assert.equal(routeKey({ ...base, key: 'Enter', buffer: '899' }).kind, 'scan')
  assert.equal(routeKey({ ...base, key: 'Enter' }).kind, 'ignore')
  assert.equal(routeKey({ ...base, key: 'T' }).kind, 'append')
})

test('Esc membatalkan kardus kecuali saat menyimpan; kolom isian dan dialog tidak disentuh', () => {
  assert.equal(routeKey({ ...base, key: 'Escape' }).kind, 'cancel')
  assert.equal(routeKey({ ...base, key: 'Escape', saving: true }).kind, 'ignore')
  assert.equal(routeKey({ ...base, key: 'Escape', cartonOpen: false }).kind, 'ignore')
  assert.equal(routeKey({ ...base, inField: true }).kind, 'ignore')
  assert.equal(routeKey({ ...base, dialogOpen: true, key: 'Enter', buffer: '1' }).kind, 'ignore')
  assert.equal(routeKey({ ...base, key: 'c', ctrl: true }).kind, 'ignore')
})

test('jawaban jaringan putus dan 5xx boleh dicoba lagi, 4xx tidak', () => {
  assert.deepEqual([0, 500, 502, 504, 422, 409, 404].map(retryable), [true, true, true, true, false, false, false])
})

test('spasi tanpa buffer tetap untuk tombol yang sedang fokus', () => {
  assert.equal(routeKey({ ...base, key: ' ' }).kind, 'ignore')
  assert.equal(routeKey({ ...base, key: ' ', buffer: 'PO' }).kind, 'append')
})

test('input dianggap diketik bila lebih dari 3 karakter dan lebih dari 45 ms per karakter', () => {
  assert.deepEqual([typedByHand(13, 13 * 46), typedByHand(13, 13 * 45), typedByHand(14, 120), typedByHand(3, 3000), typedByHand(4, 4 * 46)], [true, false, false, false, true])
})

test('jeda ketik diukur dari waktu kejadian tombol, bukan saat handler sempat berjalan', () => {
  const source = readFileSync(path.join(process.cwd(), 'src/app/packing/station.tsx'), 'utf8')
  assert.ok(source.includes('typedFrom.current = event.timeStamp'))
  assert.ok(source.includes('event.timeStamp - typedFrom.current'))
  assert.ok(!source.includes('performance.now()'))
})
