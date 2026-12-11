import { test } from 'node:test'
import assert from 'node:assert/strict'
import { freeRecordingPath, hashBlob, readRecording, writeRecording, type DirectoryLike } from '@/app/packing/folder'

const memoryDirectory = (options: { failWith?: string } = {}) => {
  const files = new Map<string, Blob | string>()
  const directory = (prefix: string): DirectoryLike => ({
    getDirectoryHandle: async name => directory(`${prefix}${name}/`),
    getFileHandle: async (name, mode) => {
      const path = `${prefix}${name}`
      if (!mode.create && !files.has(path)) throw new DOMException(`${name} tidak ada.`, 'NotFoundError')
      return {
        getFile: async () => new File([files.get(path) ?? ''], name),
        createWritable: async () => {
          let content: Blob | string = ''
          return {
            write: async data => {
              if (options.failWith) throw new Error(options.failWith)
              content = data
            },
            close: async () => {
              files.set(path, content)
            },
          }
        },
      }
    },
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

test('membaca rekaman dari folder, null bila tidak ada', async () => {
  const root = memoryDirectory()
  await writeRecording(root, '2026-12-07/Packing_CNTG-26-0001-001_r1.webm', new Blob(['video']), {})
  const file = await readRecording(root, '2026-12-07/Packing_CNTG-26-0001-001_r1.webm')
  assert.equal(await file?.text(), 'video')
  assert.equal(await readRecording(root, '2026-12-07/Packing_CNTG-26-0001-002_r2.webm'), null)
  const broken: DirectoryLike = {
    getDirectoryHandle: async () => {
      throw new DOMException('izin ditolak', 'NotAllowedError')
    },
    getFileHandle: async () => {
      throw new DOMException('izin ditolak', 'NotAllowedError')
    },
  }
  await assert.rejects(readRecording(broken, '2026-12-07/a.webm'), /izin ditolak/)
})

test('rekaman mp4 ditulis bersama .json di folder tanggal', async () => {
  const root = memoryDirectory()
  await writeRecording(root, '2026-12-11/Packing_CNTG-26-0100-001_r1.mp4', new Blob(['video']), { code: 'CNTG-26-0100-001' })
  assert.deepEqual(await root.contents(), {
    '2026-12-11/Packing_CNTG-26-0100-001_r1.mp4': 'video',
    '2026-12-11/Packing_CNTG-26-0100-001_r1.json': '{\n  "code": "CNTG-26-0100-001"\n}',
  })
})

test('nama video yang sudah ada di folder diberi akhiran -2, -3, dan seterusnya', async () => {
  const root = memoryDirectory()
  const name = { number: 'PO.00100/CNTG/FLEXO/2026', index: 2, ean13: '8992009010031' }
  const started = new Date('2026-12-11T06:04:04Z')
  const first = await freeRecordingPath(root, name, started, 'mp4')
  assert.equal(first, '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031.mp4')
  await writeRecording(root, first, new Blob(['satu']), {})
  const second = await freeRecordingPath(root, name, started, 'mp4')
  assert.equal(second, '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031-2.mp4')
  await writeRecording(root, second, new Blob(['dua']), {})
  assert.equal(await freeRecordingPath(root, name, started, 'mp4'), '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031-3.mp4')
  assert.equal(await freeRecordingPath(root, name, started, 'webm'), '2026-12-11/PO.00100_CNTG_FLEXO_2026-002-8992009010031.webm')
  assert.equal(await (await readRecording(root, first))?.text(), 'satu')
})
