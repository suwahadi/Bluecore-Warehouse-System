import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prefixedKey, STORAGE_PREFIX } from '@/server/storage/s3-client'

test('kunci diberi awalan sesuai jenis file', () => {
  assert.equal(prefixedKey(STORAGE_PREFIX.recordings, 'CNTG/2026-12/r1.webm'), 'rekaman/CNTG/2026-12/r1.webm')
  assert.equal(prefixedKey(STORAGE_PREFIX.evidence, 'CNTG/2026-12/f1.pdf'), 'surat-jalan/CNTG/2026-12/f1.pdf')
})

test('kunci yang keluar dari awalan ditolak', () => {
  for (const bad of ['', '/CNTG/a.webm', '../surat-jalan/a.pdf', 'CNTG/../../a.webm', 'CNTG\\a.webm', 'CNTG//a.webm'])
    assert.throws(() => prefixedKey(STORAGE_PREFIX.recordings, bad), { message: 'Kunci file tidak valid.' })
})
