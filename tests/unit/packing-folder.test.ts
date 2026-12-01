import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashBlob, writeRecording, type DirectoryLike } from '@/app/packing/folder'

const memoryDirectory = (options: { failWith?: string } = {}) => {
  const files = new Map<string, Blob | string>()
  const directory = (prefix: string): DirectoryLike => ({
    getDirectoryHandle: async name => directory(`${prefix}${name}/`),
    getFileHandle: async name => ({
      createWritable: async () => {
        let content: Blob | string = ''
        return {
          write: async data => {
            if (options.failWith) throw new Error(options.failWith)
            content = data
          },
          close: async () => {
            files.set(`${prefix}${name}`, content)
          },
        }
      },
    }),
  })
  const root = directory('')
  return {
    ...root,
    contents: async () => Object.fromEntries(await Promise.all([...files].map(async ([path, data]) => [path, typeof data === 'string' ? data : await data.text()] as const))),
  }
}

test('rekaman ditulis ke folder tanggal: video dan .json', async () => {
  const root = memoryDirectory()
  await writeRecording(root, '2026-11-30/Packing_CNTG-26-0002-001_r1.webm', new Blob(['video']), { code: 'CNTG-26-0002-001' })
  assert.deepEqual(await root.contents(), {
    '2026-11-30/Packing_CNTG-26-0002-001_r1.webm': 'video',
    '2026-11-30/Packing_CNTG-26-0002-001_r1.json': '{\n  "code": "CNTG-26-0002-001"\n}',
  })
})

test('SHA-256 berkas video', async () => {
  assert.equal(await hashBlob(new Blob(['abc'])), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('galat menulis diteruskan, supaya kardus tetap terbuka', async () => {
  await assert.rejects(writeRecording(memoryDirectory({ failWith: 'disk penuh' }), '2026-11-30/a.webm', new Blob(['v']), {}), /disk penuh/)
})
