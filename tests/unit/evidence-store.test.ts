import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { diskEvidenceStore } from '@/server/storage/evidence'

const withRoot = async (run: (root: string) => Promise<void>) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bukti-sj-'))
  try {
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

test('simpan, baca, dan hapus file bukti tanpa sisa .part', async () => {
  await withRoot(async root => {
    const store = diskEvidenceStore(root)
    await store.write('CNTG/2026-11/a.pdf', new Uint8Array([1, 2, 3]))
    assert.equal(await store.size('CNTG/2026-11/a.pdf'), 3)
    assert.deepEqual([...((await store.read('CNTG/2026-11/a.pdf')) ?? [])], [1, 2, 3])
    assert.deepEqual(await readdir(path.join(root, 'CNTG', '2026-11')), ['a.pdf'])
    await store.remove('CNTG/2026-11/a.pdf')
    assert.equal(await store.read('CNTG/2026-11/a.pdf'), null)
    assert.equal(await store.size('CNTG/2026-11/a.pdf'), null)
    await store.remove('CNTG/2026-11/a.pdf')
  })
})

test('path di luar folder bukti ditolak', async () => {
  await withRoot(async root => {
    const store = diskEvidenceStore(path.join(root, 'bukti'))
    await assert.rejects(store.write('../luar.pdf', new Uint8Array([1])))
    await assert.rejects(store.read('../../luar.pdf'))
    assert.deepEqual(await readdir(root), [])
  })
})
