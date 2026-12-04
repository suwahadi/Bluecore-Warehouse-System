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

test('multipart: body yang tiba dalam beberapa potong disusun utuh', async () => {
  const form = new FormData()
  form.append('files', new File([new Uint8Array([10, 20, 30, 40, 50, 60, 70])], 'hal 1.jpg'))
  form.append('note', 'diterima lengkap')
  const source = new Request('http://localhost/api/v1/x', { method: 'POST', body: form })
  const whole = new Uint8Array(await source.arrayBuffer())
  const pieces = [whole.slice(0, 5), whole.slice(5, 60), whole.slice(60)]
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const piece of pieces) controller.enqueue(piece)
      controller.close()
    },
  })
  const streamed: RequestInit & { duplex: 'half' } = { method: 'POST', body, headers: { 'content-type': source.headers.get('content-type') ?? '' }, duplex: 'half' }
  const request = new Request('http://localhost/api/v1/x', streamed)
  const parsed = await readMultipartForm(request, 4096)
  assert.deepEqual([...(parsed.files[0]?.bytes ?? [])], [10, 20, 30, 40, 50, 60, 70])
  assert.deepEqual(parsed.fields, { note: 'diterima lengkap' })
})
