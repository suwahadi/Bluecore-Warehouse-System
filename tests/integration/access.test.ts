import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { GET as auditRoute } from '@/app/api/v1/audit-events/route'
import { GET as exportRoute } from '@/app/api/v1/audit-events/export/route'
import { GET as dataSourcesRoute } from '@/app/api/v1/data-sources/route'
import { GET as producersRoute, POST as createProducerRoute } from '@/app/api/v1/producers/route'
import { GET as productCodesRoute } from '@/app/api/v1/product-codes/route'
import { PUT as lotsRoute } from '@/app/api/v1/purchase-orders/[id]/lots/route'
import { POST as printRoute } from '@/app/api/v1/purchase-orders/[id]/prints/route'
import { POST as poCheckRoute } from '@/app/api/v1/purchase-orders/check/route'
import { GET as poListRoute } from '@/app/api/v1/purchase-orders/route'
import { GET as rolesRoute } from '@/app/api/v1/roles/route'
import { PATCH as patchStationRoute } from '@/app/api/v1/stations/[id]/route'
import { GET as stationsRoute, POST as createStationRoute } from '@/app/api/v1/stations/route'
import { POST as deactivateRoute } from '@/app/api/v1/users/[id]/deactivate/route'
import { GET as listUsersRoute, POST as createUserRoute } from '@/app/api/v1/users/route'
import type { RouteHandler } from '@/server/http'
import { auditCount, call, createProducer, errorCode, useTestDatabase } from './harness'
import { signedIn } from './flows'

useTestDatabase()

const API_ROOT = path.join(process.cwd(), 'src', 'app', 'api', 'v1')
const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

const routeFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? routeFiles(path.join(dir, entry.name)) : entry.name === 'route.ts' ? [path.join(dir, entry.name)] : [],
  )

test('setiap route handler /api/v1 dibuat lewat defineRoute dengan aturan akses', async () => {
  const files = routeFiles(API_ROOT)
  assert.ok(files.length >= 19)
  for (const file of files) {
    const module = (await import(pathToFileURL(file).href)) as Record<string, unknown>
    const handlers = Object.entries(module).filter(([name]) => HTTP_METHODS.includes(name))
    assert.ok(handlers.length > 0, `${file} tidak mengekspor handler`)
    for (const [name, handler] of handlers) {
      const access = (handler as Partial<RouteHandler>).access
      assert.ok(access && typeof access.kind === 'string', `${name} di ${file} tanpa aturan akses`)
    }
  }
})

type ProtectedCall = { label: string; handler: RouteHandler; method: string; body?: unknown }

const userCalls: ProtectedCall[] = [
  { label: 'daftar akun', handler: listUsersRoute, method: 'GET' },
  { label: 'tambah akun', handler: createUserRoute, method: 'POST', body: { name: 'Penyusup', username: 'penyusup', password: 'penyusup-123', role: 'staff' } },
  { label: 'matriks peran', handler: rolesRoute, method: 'GET' },
  { label: 'daftar PO', handler: poListRoute, method: 'GET' },
]
const superadminCalls: ProtectedCall[] = [
  { label: 'daftar produsen', handler: producersRoute, method: 'GET' },
  { label: 'tambah produsen', handler: createProducerRoute, method: 'POST', body: { note: 'produsen baru', code: 'LIAR', name: 'Produsen Liar' } },
  { label: 'log audit', handler: auditRoute, method: 'GET' },
  { label: 'periksa PO', handler: poCheckRoute, method: 'POST', body: {} },
  { label: 'ekspor audit', handler: exportRoute, method: 'GET' },
  { label: 'sumber data', handler: dataSourcesRoute, method: 'GET' },
  { label: 'kode produk', handler: productCodesRoute, method: 'GET' },
]
const adminCalls: ProtectedCall[] = [
  { label: 'daftar stasiun', handler: stationsRoute, method: 'GET' },
  { label: 'tambah stasiun', handler: createStationRoute, method: 'POST', body: { name: 'Stasiun Liar' } },
  { label: 'simpan BN dan ED', handler: lotsRoute, method: 'PUT', body: { lots: [] } },
  { label: 'cetak label', handler: printRoute, method: 'POST', body: { from: 1, to: 1 } },
]

const expectCode = async (calls: ProtectedCall[], cookie: string | undefined, code: string, who: string) => {
  for (const { label, handler, method, body } of calls) assert.equal(await errorCode(await call(handler, { method, body, cookie })), code, `${label} oleh ${who}`)
}

test('tanpa sesi: setiap endpoint pengelolaan menjawab 401', async () => {
  await expectCode([...userCalls, ...superadminCalls, ...adminCalls], undefined, 'UNAUTHENTICATED', 'tamu')
})

test('setiap peran hanya membuka endpoint miliknya, setiap penolakan tercatat', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const staff = await signedIn('staff', 'Staf Cantiga', producerId)
  const admin = await signedIn('admin', 'Admin Cantiga', producerId)
  const superadmin = await signedIn('superadmin', 'Superadmin Bluecore')
  await expectCode([...userCalls, ...superadminCalls, ...adminCalls], staff.cookie, 'FORBIDDEN', 'staf')
  await expectCode(superadminCalls, admin.cookie, 'FORBIDDEN', 'admin')
  await expectCode(adminCalls, superadmin.cookie, 'FORBIDDEN', 'superadmin')
  const denied = userCalls.length + superadminCalls.length + adminCalls.length + superadminCalls.length + adminCalls.length
  assert.equal(await auditCount('access.denied'), denied)
})

test('stasiun: kode berurutan per produsen, produsen lain tidak bisa melihat atau mengubah', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const sjb = await createProducer('SJBT', 'SJB')
  const cantigaAdmin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const sjbAdmin = await signedIn('admin', 'Admin SJB', sjb)
  const create = async (cookie: string, name: string) => ((await (await call(createStationRoute, { method: 'POST', cookie, body: { name } })).json()) as { station: { id: string; code: string } }).station
  const first = await create(cantigaAdmin.cookie, 'Meja Packing Depan')
  assert.equal(first.code, 'ST-01')
  assert.equal((await create(cantigaAdmin.cookie, 'Meja Retur')).code, 'ST-02')
  assert.equal((await create(sjbAdmin.cookie, 'Meja SJB')).code, 'ST-01')
  const sjbList = (await (await call(stationsRoute, { cookie: sjbAdmin.cookie })).json()) as { items: Array<{ name: string }> }
  assert.deepEqual(sjbList.items.map(item => item.name), ['Meja SJB'])
  assert.equal(await errorCode(await call(patchStationRoute, { method: 'PATCH', cookie: sjbAdmin.cookie, params: { id: first.id }, body: { version: 1, status: 'inactive' } })), 'NOT_FOUND')
  const updated = await call(patchStationRoute, { method: 'PATCH', cookie: cantigaAdmin.cookie, params: { id: first.id }, body: { version: 1, status: 'inactive' } })
  assert.equal(((await updated.json()) as { station: { status: string } }).station.status, 'inactive')
  const stale = await call(patchStationRoute, { method: 'PATCH', cookie: cantigaAdmin.cookie, params: { id: first.id }, body: { version: 1, name: 'Nama Baru' } })
  assert.equal(await errorCode(stale), 'VERSION_CONFLICT')
})

test('ekspor audit: CSV ber-BOM dan sel berawalan rumus dinetralkan', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const superadmin = await signedIn('superadmin', 'Superadmin Audit')
  const created = (await (await call(createUserRoute, { method: 'POST', cookie: superadmin.cookie, body: { name: 'Uji Rumus', username: 'uji.rumus', password: 'sementara-123', role: 'admin', producerId } })).json()) as { user: { id: string } }
  await signedIn('admin', 'Admin Cadangan', producerId)
  const deactivated = await call(deactivateRoute, { method: 'POST', cookie: superadmin.cookie, params: { id: created.user.id }, body: { version: 1, reason: '=HYPERLINK("x")' } })
  assert.equal(deactivated.status, 200)
  const response = await call(exportRoute, { cookie: superadmin.cookie, query: { action: 'user.deactivated' } })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') ?? '', /text\/csv/)
  const bytes = new Uint8Array(await response.arrayBuffer())
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf])
  const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
  assert.ok(text.startsWith('﻿"Waktu (UTC)"'))
  assert.equal(text.trim().split('\r\n').length, 2)
  assert.ok(text.includes(`"'=HYPERLINK(""x"")"`))
  const list = (await (await call(auditRoute, { cookie: superadmin.cookie, query: { action: 'user.created' } })).json()) as { items: Array<{ action: string; actorName: string }> }
  assert.equal(list.items.length, 1)
  assert.equal(list.items[0]?.actorName, 'Superadmin Audit')
})

test('stasiun baru tanpa nama diberi nama dari kodenya oleh server', async () => {
  const cantiga = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  await call(createStationRoute, { method: 'POST', cookie: admin.cookie, body: { name: 'Meja Depan' } })
  const created = (await (await call(createStationRoute, { method: 'POST', cookie: admin.cookie, body: {} })).json()) as { station: { code: string; name: string } }
  assert.deepEqual([created.station.code, created.station.name], ['ST-02', 'Stasiun 02'])
})
