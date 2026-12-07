import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import type { S3ClientConfig } from '@aws-sdk/client-s3'

type FakeRequest = { method: string; path: string; headers: Record<string, string>; body?: unknown }

type FakeResponse = { statusCode: number; headers: Record<string, string>; body: Readable }

const reply = (statusCode: number, body: Uint8Array | string = '', headers: Record<string, string> = {}): { response: FakeResponse } => ({
  response: { statusCode, headers: { 'content-length': String(typeof body === 'string' ? Buffer.byteLength(body) : body.byteLength), ...headers }, body: Readable.from([Buffer.from(body)]) },
})

const NO_SUCH_KEY = '<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>'

const bodyBytes = async (body: unknown): Promise<Uint8Array> => {
  if (body === undefined || body === null) return new Uint8Array()
  if (body instanceof Uint8Array) return body
  if (typeof body === 'string') return Buffer.from(body)
  if (body instanceof Readable) return new Uint8Array(await buffer(body))
  throw new Error('Isi permintaan S3 tiruan tidak dikenal.')
}

const header = (headers: Record<string, string>, name: string): string | undefined => Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]

const aborted = (): Error => Object.assign(new Error('Permintaan S3 dibatalkan.'), { name: 'AbortError' })

const receivedUntilLength = (body: unknown, length: number, abortSignal: AbortSignal | undefined): Promise<Uint8Array> => {
  if (!(body instanceof Readable)) return bodyBytes(body)
  return new Promise((resolve, reject) => {
    abortSignal?.addEventListener('abort', () => reject(aborted()), { once: true })
    const chunks: Buffer[] = []
    let total = 0
    body.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
      total += chunk.byteLength
      if (total >= length) resolve(new Uint8Array(Buffer.concat(chunks).subarray(0, length)))
    })
  })
}

export const fakeS3 = (options: { onPut?: (headers: Record<string, string>) => void } = {}) => {
  const objects = new Map<string, Uint8Array>()
  const requests: string[] = []
  const handle = async (request: FakeRequest, requestOptions: { abortSignal?: AbortSignal } = {}): Promise<{ response: FakeResponse }> => {
    requests.push(`${request.method} ${request.path}`)
    const key = decodeURIComponent(request.path.replace(/^\//, ''))
    const stored = objects.get(key)
    if (request.method === 'PUT') {
      options.onPut?.(Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name.toLowerCase(), value])))
      objects.set(key, await receivedUntilLength(request.body, Number(header(request.headers, 'content-length') ?? 0), requestOptions.abortSignal))
      return reply(200, '', { etag: '"uji"' })
    }
    if (request.method === 'DELETE') {
      objects.delete(key)
      return reply(204)
    }
    if (!stored) return request.method === 'HEAD' ? reply(404) : reply(404, NO_SUCH_KEY, { 'content-type': 'application/xml' })
    if (request.method === 'HEAD') return { response: { statusCode: 200, headers: { 'content-length': String(stored.byteLength), 'content-type': 'video/webm' }, body: Readable.from([]) } }
    const range = /^bytes=(\d+)-(\d+)$/.exec(header(request.headers, 'range') ?? '')
    if (!range) return reply(200, stored, { 'content-type': 'video/webm' })
    const start = Number(range[1])
    const end = Math.min(Number(range[2]), stored.byteLength - 1)
    return reply(206, stored.slice(start, end + 1), { 'content-type': 'video/webm', 'content-range': `bytes ${start}-${end}/${stored.byteLength}` })
  }
  const handler = { handle, updateHttpClientConfig: () => undefined, httpHandlerConfigs: () => ({}) } as unknown as NonNullable<S3ClientConfig['requestHandler']>
  return { handler, objects, requests }
}
