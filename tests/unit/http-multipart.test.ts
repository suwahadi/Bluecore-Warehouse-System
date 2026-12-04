import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AppError } from '@/domain/errors'
import { readMultipartForm } from '@/server/http'

const formRequest = (form: FormData) => new Request('http://localhost/api/v1/x', { method: 'POST', body: form })

test('multipart: file di kunci files dan isian teks terpisah', async () => {
  const form = new FormData()
  form.append('files', new File([new Uint8Array([1, 2, 3])], 'a.pdf'))
  form.append('files', new File([new Uint8Array([4])], 'b.png'))
  form.append('version', '3')
  const parsed = await readMultipartForm(formRequest(form), 1024)
  assert.deepEqual(
    parsed.files.map(file => [file.name, [...file.bytes]]),
    [
      ['a.pdf', [1, 2, 3]],
      ['b.png', [4]],
    ],
  )
  assert.deepEqual(parsed.fields, { version: '3' })
})

test('multipart: bukan multipart ditolak 415, terlalu besar ditolak 413', async () => {
  await assert.rejects(readMultipartForm(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }), 1024), (error: AppError) => error.code === 'UNSUPPORTED_MEDIA_TYPE')
  const form = new FormData()
  form.append('files', new File([new Uint8Array(4096)], 'besar.pdf'))
  await assert.rejects(readMultipartForm(formRequest(form), 1024), (error: AppError) => error.code === 'PAYLOAD_TOO_LARGE')
})
