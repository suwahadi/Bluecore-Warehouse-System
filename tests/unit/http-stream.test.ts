import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAppError } from '@/domain/errors'
import { defineRoute, json } from '@/server/http'

process.env.DATABASE_URL ??= 'mysql://uji:uji@127.0.0.1:3306/bluecore_warehouse_test'
process.env.APP_ORIGIN ??= 'http://localhost:3000'

const chunks = (...parts: number[][]): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(Uint8Array.from(part))
      controller.close()
    },
  })

const request = (body: ReadableStream<Uint8Array>, headers: Record<string, string>) =>
  new Request('http://localhost:3000/api/v1/x', { method: 'PUT', headers: { origin: 'http://localhost:3000', 'content-type': 'application/octet-stream', ...headers }, body, duplex: 'half' } as RequestInit)

const outcome: { calls: number; read: number[] | null; error: string | null } = { calls: 0, read: null, error: null }

const route = defineRoute({
  access: { kind: 'public' },
  doc: { tag: 'Sistem', summary: 'uji stream', success: { status: 200 } },
  stream: { maxBytes: 8 },
  handler: async ({ stream }) => {
    outcome.calls += 1
    try {
      outcome.read = [...new Uint8Array(await new Response(stream?.body).arrayBuffer())]
    } catch (error) {
      outcome.error = isAppError(error) ? error.code : String(error)
      throw error
    }
    return json({ bytes: stream?.bytes })
  },
})

const reset = () => Object.assign(outcome, { calls: 0, read: null, error: null })

const codeOf = async (response: Response): Promise<string | undefined> => ((await response.json()) as { error?: { code?: string } }).error?.code

test('stream: isi terbaca utuh tanpa ditampung route', async () => {
  reset()
  const response = await route(request(chunks([1, 2], [3, 4, 5]), { 'content-length': '5' }), undefined)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { bytes: 5 })
  assert.deepEqual(outcome.read, [1, 2, 3, 4, 5])
})

test('stream: tanpa Content-Length ditolak 400', async () => {
  reset()
  const response = await route(request(chunks([1]), {}), undefined)
  assert.equal(response.status, 400)
  assert.equal(((await response.json()) as { error: { message: string } }).error.message, 'Ukuran file (Content-Length) wajib dikirim.')
  assert.equal(outcome.calls, 0)
})

test('stream: Content-Length di atas batas ditolak 413 tanpa membaca isi', async () => {
  reset()
  const response = await route(request(chunks([1]), { 'content-length': '9' }), undefined)
  assert.equal(response.status, 413)
  assert.equal(outcome.calls, 0)
})

test('stream: isi lebih panjang dari yang dinyatakan gagal saat dibaca', async () => {
  reset()
  const response = await route(request(chunks([1, 2, 3], [4, 5, 6]), { 'content-length': '4' }), undefined)
  assert.equal(outcome.error, 'PAYLOAD_TOO_LARGE')
  assert.equal(response.status, 413)
  assert.equal(await codeOf(response), 'PAYLOAD_TOO_LARGE')
})

test('stream: bukan octet-stream ditolak 415', async () => {
  reset()
  const response = await route(request(chunks([1]), { 'content-length': '1', 'content-type': 'application/json' }), undefined)
  assert.equal(response.status, 415)
  assert.equal(outcome.calls, 0)
})
