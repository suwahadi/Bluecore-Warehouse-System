import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { defineRoute, json } from '@/server/http'
import { buildOpenApi, loadApiRoutes, toYaml, type ApiRoute } from '@/server/openapi'

const APP_DIR = path.join(process.cwd(), 'src', 'app')
const CONTRACT = path.resolve(process.cwd(), '..', 'docs', 'api-v1.yaml')

test('docs/api-v1.yaml sama dengan kontrak yang dibuat dari kode (jalankan npm run openapi bila berbeda)', async () => {
  const generated = toYaml(buildOpenApi(await loadApiRoutes(APP_DIR)))
  assert.equal(readFileSync(CONTRACT, 'utf8'), generated)
})

test('setiap operasi punya ringkasan, aturan akses, dan skema respons JSON', async () => {
  const routes = await loadApiRoutes(APP_DIR)
  assert.equal(routes.length, 76)
  for (const route of routes) {
    const label = `${route.method} ${route.path}`
    assert.ok(route.handler.doc.summary.length > 5, label)
    assert.ok(route.handler.access.kind, label)
    const { success } = route.handler.doc
    if (success.status !== 204 && success.contentType !== 'text/csv' && success.contentType !== 'file' && success.contentType !== 'video') assert.ok(success.schema, `${label} tanpa skema respons`)
  }
  const document = buildOpenApi(routes) as { paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, unknown> }> }>> }
  for (const route of routes.filter(item => item.handler.doc.success.contentType === 'file'))
    assert.deepEqual(Object.keys(document.paths[route.path]?.[route.method.toLowerCase()]?.responses['200']?.content ?? {}), ['application/pdf', 'image/jpeg', 'image/png'])
})

test('unggah rekaman didokumentasikan sebagai isi biner dengan Content-Length', async () => {
  const document = buildOpenApi(await loadApiRoutes(APP_DIR)) as {
    paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: unknown }> }; parameters?: Array<{ name: string; in: string; required?: boolean }>; responses: Record<string, unknown>; tags?: string[] }>>
  }
  const upload = document.paths['/api/v1/recordings/{id}/file']?.put
  assert.deepEqual(upload?.requestBody?.content, { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } })
  assert.ok(upload?.parameters?.some(parameter => parameter.name === 'content-length' && parameter.in === 'header' && parameter.required))
  for (const status of ['400', '413', '415']) assert.ok(upload?.responses[status], status)
  assert.deepEqual(upload?.tags, ['Rekaman'])
  const file = document.paths['/api/v1/recordings/{id}/file']?.get
  assert.deepEqual(Object.keys(file?.responses ?? {}).filter(status => status.startsWith('2') || status === '416'), ['200', '206', '416'])
  assert.ok(file?.parameters?.some(parameter => parameter.name === 'range' && parameter.in === 'header' && !parameter.required))
  for (const status of ['200', '206']) assert.deepEqual(Object.keys((file?.responses[status] as { content?: Record<string, unknown> } | undefined)?.content ?? {}), ['video/mp4', 'video/webm'], status)
})

test('kontrak cetak surat jalan menerima catatan multibaris seperti server', async () => {
  const document = buildOpenApi(await loadApiRoutes(APP_DIR)) as {
    paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: { properties: Record<string, { anyOf?: Array<{ type?: string; pattern?: string }> }> } }> } }>>
  }
  const note = document.paths['/api/v1/shipments']?.post?.requestBody?.content['application/json']?.schema.properties.note
  const pattern = note?.anyOf?.find(option => option.type === 'string')?.pattern
  assert.ok(pattern, 'pola catatan cetak tidak ditemukan')
  assert.ok(new RegExp(pattern, 'u').test('Kardus 2 penyok\r\ndiganti besok'))
  assert.ok(!new RegExp(pattern, 'u').test('uji\u0007bel'))
})

test('operasi yang mengubah data mencantumkan galat Origin, ganti password, dan konfirmasi bila diperlukan', async () => {
  const document = buildOpenApi(await loadApiRoutes(APP_DIR)) as { paths: Record<string, Record<string, { responses: Record<string, { description: string }>; 'x-bluecore-step-up'?: string }>> }
  const role = document.paths['/api/v1/users/{id}/role']?.post
  assert.equal(role?.['x-bluecore-step-up'], 'target-superadmin')
  for (const code of ['ORIGIN_MISMATCH', 'STEP_UP_REQUIRED', 'PASSWORD_CHANGE_REQUIRED', 'OUT_OF_SCOPE']) assert.match(role?.responses['403']?.description ?? '', new RegExp(code))
  assert.match(role?.responses['409']?.description ?? '', /LAST_SUPERADMIN/)
  assert.match(role?.responses['409']?.description ?? '', /LAST_PRODUCER_ADMIN/)
  const password = document.paths['/api/v1/auth/password']?.put
  assert.doesNotMatch(password?.responses['403']?.description ?? '', /PASSWORD_CHANGE_REQUIRED/)
  assert.equal(document.paths['/api/v1/producers']?.post?.['x-bluecore-step-up'], 'always')
  const health = document.paths['/api/v1/health']?.get
  assert.deepEqual(Object.keys(health?.responses ?? {}), ['200', '500'])
})

test('unggah file sumber data terdokumentasi sebagai octet-stream, simpan dan pulihkan wajib konfirmasi', async () => {
  const document = buildOpenApi(await loadApiRoutes(APP_DIR)) as {
    paths: Record<string, Record<string, { requestBody?: { content: Record<string, unknown> }; parameters?: Array<{ name: string; in: string; schema: Record<string, unknown> }>; responses: Record<string, { description: string }>; 'x-bluecore-step-up'?: string }>>
  }
  const upload = document.paths['/api/v1/data-sources/{source}/imports']?.post
  assert.deepEqual(Object.keys(upload?.requestBody?.content ?? {}), ['application/octet-stream'])
  assert.ok(upload?.parameters?.some(parameter => parameter.name === 'x-file-name' && parameter.in === 'header'))
  assert.deepEqual(upload?.parameters?.find(parameter => parameter.name === 'source')?.schema, { type: 'string', enum: ['ean', 'karton', 'kode', 'po'] })
  assert.match(upload?.responses['413']?.description ?? '', /PAYLOAD_TOO_LARGE/)
  assert.equal(upload?.['x-bluecore-step-up'], undefined)
  assert.equal(document.paths['/api/v1/data-sources/{source}/imports/{id}/apply']?.post?.['x-bluecore-step-up'], 'always')
  assert.equal(document.paths['/api/v1/data-sources/{source}/versions/{n}/restore']?.post?.['x-bluecore-step-up'], 'always')
  assert.equal(document.paths['/api/v1/data-sources/{source}/versions/{n}']?.get?.parameters?.find(parameter => parameter.name === 'n')?.schema.type, 'integer')
})

test('penulis YAML: kunci khusus dikutip, wadah kosong ditulis ringkas, daftar bersarang rapi', () => {
  assert.equal(
    toYaml({ plain: 'a', '200': { ok: true }, '/path/{id}': [], empty: {}, list: [{ a: 1, b: [null, 'x'] }, [1, 2]], yes: 'kata cadangan' }),
    [
      '"200":',
      '  ok: true',
      'plain: "a"',
      '"/path/{id}": []',
      'empty: {}',
      'list:',
      '  - a: 1',
      '    b:',
      '      - null',
      '      - "x"',
      '  - - 1',
      '    - 2',
      '"yes": "kata cadangan"',
      '',
    ].join('\n'),
  )
})

const syntheticRoutes = (): ApiRoute[] => [
  {
    path: '/api/v1/uji/{id}/unggah',
    method: 'POST',
    handler: defineRoute({
      access: { kind: 'permission', permission: 'shipping.manage' },
      doc: { tag: 'Pengiriman', summary: 'Uji unggah multipart', success: { status: 200, schema: z.strictObject({ ok: z.boolean() }) } },
      form: { maxBytes: 1024, fields: z.strictObject({ version: z.string() }) },
      handler: async () => json({ ok: true }),
    }),
  },
  {
    path: '/api/v1/uji/{id}/file',
    method: 'GET',
    handler: defineRoute({
      access: { kind: 'permission', permission: 'shipping.read' },
      doc: { tag: 'Pengiriman', summary: 'Uji buka file', success: { status: 200, contentType: 'file' } },
      handler: async () => new Response('x'),
    }),
  },
]

type SyntheticDocument = {
  paths: Record<string, Record<string, { requestBody?: { content: Record<string, { schema: { properties: Record<string, { items?: { format?: string } }> } }> }; responses: Record<string, { content?: Record<string, { schema: unknown }> }> }>>
}

test('unggah multipart terdokumentasi sebagai multipart/form-data dengan files biner', () => {
  const document = buildOpenApi(syntheticRoutes()) as SyntheticDocument
  const body = document.paths['/api/v1/uji/{id}/unggah']?.post?.requestBody?.content['multipart/form-data']
  assert.equal(body?.schema.properties.files?.items?.format, 'binary')
  assert.ok(body?.schema.properties.version)
})

test('respons file terdokumentasi sebagai PDF, JPEG, dan PNG biner', () => {
  const document = buildOpenApi(syntheticRoutes()) as SyntheticDocument
  const content = document.paths['/api/v1/uji/{id}/file']?.get?.responses['200']?.content ?? {}
  assert.deepEqual(Object.keys(content), ['application/pdf', 'image/jpeg', 'image/png'])
  assert.deepEqual(content['application/pdf']?.schema, { type: 'string', format: 'binary' })
})

test('dokumen tambah produsen tidak menyebut blok ID barcode yang kolomnya sudah dihapus', async () => {
  const document = buildOpenApi(await loadApiRoutes(APP_DIR)) as { paths: Record<string, Record<string, { description?: string }>> }
  const description = document.paths['/api/v1/producers']?.post?.description ?? ''
  assert.ok(description.includes('Wajib catatan perubahan.'))
  assert.equal(description.includes('blok ID barcode'), false)
})

test('kontrak rekaman menjelaskan pemutaran disk dan kedua mode S3', async () => {
  const document = buildOpenApi(await loadApiRoutes(APP_DIR)) as { paths: Record<string, Record<string, { description?: string }>> }
  const play = document.paths['/api/v1/recordings/{id}/play']?.post?.description ?? ''
  assert.match(play, /S3_PLAYBACK=app/)
  assert.match(play, /S3_PLAYBACK=direct/)
  const file = document.paths['/api/v1/recordings/{id}/file']?.get?.description ?? ''
  assert.match(file, /S3_PLAYBACK=app/)
})
