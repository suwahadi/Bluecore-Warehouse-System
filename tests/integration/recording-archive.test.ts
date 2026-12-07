import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { cartons, productionJobs, recordings } from '@/server/db/schema'
import { newId } from '@/server/security'
import { unpackCarton } from '@/server/services/packing-service'
import { latestRecordingOfCarton } from '@/server/services/recording-archive-service'
import { GET as listRoute } from '@/app/api/v1/recordings/route'
import { GET as detailRoute } from '@/app/api/v1/recordings/[id]/route'
import { contextOf, PACKING_NOW, packOne, packingSetup } from '../support/packing'
import { confirmStepUp, signedIn } from './flows'
import { call, createProducer, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000031', ip: '10.0.0.31', userAgent: 'integration-test' }
const HOUR_MS = 60 * 60 * 1000
const at = (hours: number): Date => new Date(PACKING_NOW.getTime() + hours * HOUR_MS)

type ListBody = {
  items: Array<{ id: string; producer: string; number: string; product: string; cartonCode: string; cartonIndex: number; cartonTotal: number; packer: string | null; station: string | null; typedInputs: number | null; cancelled: boolean; held: boolean }>
  total: number
  page: number
  pageSize: number
  counts: Record<string, number>
  options: { stations: string[]; packers: Array<{ id: string; name: string }>; producers: Array<{ id: string; name: string }> }
}

const recordingOf = async (cartonId: string): Promise<string> => {
  const rows = await db().select({ id: recordings.id, startedAt: recordings.startedAt }).from(recordings).where(eq(recordings.cartonId, cartonId))
  const latest = rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0]
  assert.ok(latest)
  return latest.id
}

const binaRecording = async (binaId: string, updatedBy: string): Promise<string> => {
  const jobId = newId()
  const cartonId = newId()
  const id = newId()
  const now = new Date()
  await db()
    .insert(productionJobs)
    .values({ id: jobId, producerId: binaId, number: 'PO.007/BINA/SACHET/2026', snapshot: { number: 'PO.007/BINA/SACHET/2026', product: 'Herbalin', variant: '10 sachet', ean13: null, code: null, qty: 40, issued: '2026-10-01', perBox: 20, box: null }, lots: [], createdAt: now, updatedAt: now, updatedBy })
  await db().insert(cartons).values({ id: cartonId, jobId, index: 1, code: 'BINA-26-0007-001', status: 'selesai', createdAt: now })
  await db()
    .insert(recordings)
    .values({ id, producerId: binaId, jobId, cartonId, packedBy: null, station: 'ST-02', startedAt: at(3), endedAt: at(3), durationMs: 60_000, bytes: 1000, sha256: 'c'.repeat(64), audio: false, deviceName: 'PC Bina', markers: [] })
  return id
}

const archiveSetup = async () => {
  const setup = await packingSetup({ printTo: 3 })
  const manual = await packOne(setup.staff, setup.printed[0]!, at(0), { typedInputs: 2 })
  const cancelled = await packOne(setup.staff, setup.printed[1]!, at(1))
  await db()
    .update(recordings)
    .set({ markers: [{ at: 1500, text: 'Scan produk' }] })
    .where(eq(recordings.cartonId, cancelled.id))
  await confirmStepUp(setup.adminCookie)
  await unpackCarton(await contextOf(setup.adminCookie), cancelled.id, { reason: 'isi tertukar', packedAt: at(1).toISOString() }, meta, at(1.5))
  const held = await packOne(setup.staff, setup.printed[2]!, at(2))
  const ids = { manual: await recordingOf(manual.id), cancelled: await recordingOf(cancelled.id), held: await recordingOf(held.id) }
  await db().update(recordings).set({ heldAt: at(2.5), heldBy: setup.superadminCtx.userId, heldRole: 'superadmin' }).where(eq(recordings.id, ids.held))
  const binaId = await createProducer('BINA', 'Bina')
  const bina = await binaRecording(binaId, setup.superadminCtx.userId)
  const superadmin = await signedIn('superadmin', 'Superadmin Arsip')
  return { ...setup, ids, binaId, bina, superadminCookie: superadmin.cookie }
}

const list = async (cookie: string, query: Record<string, string> = {}): Promise<ListBody> => {
  const response = await call(listRoute, { cookie, query })
  assert.equal(response.status, 200, await response.clone().text())
  return (await response.json()) as ListBody
}

const idsOf = (body: ListBody): string[] => body.items.map(item => item.id)

test('Admin melihat rekaman produsennya saja, terbaru dulu, dengan jumlah per jenis', async () => {
  const { adminCookie, ids, staff } = await archiveSetup()
  const body = await list(adminCookie)
  assert.deepEqual(idsOf(body), [ids.held, ids.cancelled, ids.manual])
  assert.deepEqual(body.counts, { semua: 3, packing: 2, dibatalkan: 1, manual: 1, hold: 1 })
  assert.equal(body.total, 3)
  assert.equal(body.page, 1)
  assert.equal(body.pageSize, 25)
  assert.deepEqual(body.options.producers, [])
  assert.deepEqual(body.options.stations, ['ST-01'])
  assert.deepEqual(body.options.packers, [{ id: staff.userId, name: staff.name }])
  const first = body.items[0]!
  assert.equal(first.number, 'PO.001/CNTG/FLEXO/2026')
  assert.equal(first.product, 'Probiomax')
  assert.equal(first.cartonCode, 'CNTG-26-0001-003')
  assert.equal(first.cartonIndex, 3)
  assert.ok(first.cartonTotal >= 3)
  assert.equal(first.packer, staff.name)
  assert.equal(first.station, 'ST-01')
  assert.equal(first.held, true)
  assert.equal(body.items[1]!.cancelled, true)
  assert.equal(body.items[2]!.typedInputs, 2)
})

test('Superadmin melihat semua produsen dan bisa menyaring satu produsen', async () => {
  const { superadminCookie, binaId, bina } = await archiveSetup()
  const all = await list(superadminCookie)
  assert.equal(all.total, 4)
  assert.equal(all.items[0]!.id, bina)
  assert.equal(all.items[0]!.producer, 'Bina')
  assert.deepEqual(
    all.options.producers.map(producer => producer.name),
    ['Bina', 'Cantiga'],
  )
  const onlyBina = await list(superadminCookie, { produsen: binaId })
  assert.deepEqual(idsOf(onlyBina), [bina])
  assert.equal(onlyBina.counts.semua, 1)
})

test('cari nomor PO, kode kardus, BARCODE KARDUS hasil scan, dan nama produk', async () => {
  const { adminCookie, superadminCookie, ids, printed } = await archiveSetup()
  assert.equal((await list(superadminCookie, { cari: '0001' })).total, 3)
  assert.equal((await list(superadminCookie, { cari: 'PO.007' })).total, 1)
  assert.deepEqual(idsOf(await list(adminCookie, { cari: 'CNTG-26-0001-002' })), [ids.cancelled])
  assert.deepEqual(idsOf(await list(adminCookie, { cari: 'cntg 26 0001 002' })), [ids.cancelled])
  const barcode = printed[1]!.barcode
  assert.ok(barcode)
  assert.deepEqual(idsOf(await list(adminCookie, { cari: barcode })), [ids.cancelled])
  assert.equal((await list(superadminCookie, { cari: 'probio' })).total, 3)
  assert.equal((await list(superadminCookie, { cari: '100%' })).total, 0)
})

test('saring jenis, stasiun, packer, dan tanggal WIB', async () => {
  const { adminCookie, ids, staff } = await archiveSetup()
  assert.deepEqual(idsOf(await list(adminCookie, { jenis: 'packing' })), [ids.held, ids.manual])
  assert.deepEqual(idsOf(await list(adminCookie, { jenis: 'dibatalkan' })), [ids.cancelled])
  assert.deepEqual(idsOf(await list(adminCookie, { jenis: 'manual' })), [ids.manual])
  assert.deepEqual(idsOf(await list(adminCookie, { jenis: 'hold' })), [ids.held])
  assert.equal((await list(adminCookie, { stasiun: 'ST-01' })).total, 3)
  assert.equal((await list(adminCookie, { stasiun: 'ST-09' })).total, 0)
  assert.equal((await list(adminCookie, { packer: staff.userId })).total, 3)
  await db().update(recordings).set({ startedAt: new Date('2026-11-18T17:30:00.000Z') }).where(eq(recordings.id, ids.manual))
  assert.deepEqual(idsOf(await list(adminCookie, { tanggal: '2026-11-19' })), [ids.manual])
  assert.deepEqual(idsOf(await list(adminCookie, { tanggal: '2026-11-18' })), [ids.held, ids.cancelled])
  const filtered = await list(adminCookie, { jenis: 'hold', tanggal: '2026-11-19' })
  assert.equal(filtered.total, 0)
  assert.deepEqual(filtered.counts, { semua: 3, packing: 2, dibatalkan: 1, manual: 1, hold: 1 })
})

test('halaman kedua berisi sisa rekaman', async () => {
  const { adminCookie, ids, cantigaId } = await archiveSetup()
  const [source] = await db().select().from(recordings).where(eq(recordings.id, ids.manual))
  assert.ok(source)
  await db()
    .insert(recordings)
    .values(Array.from({ length: 24 }, (_, index) => ({ ...source, id: newId(), producerId: cantigaId, startedAt: new Date(PACKING_NOW.getTime() - (index + 1) * 60_000) })))
  const first = await list(adminCookie)
  assert.equal(first.total, 27)
  assert.equal(first.items.length, 25)
  const second = await list(adminCookie, { halaman: '2' })
  assert.equal(second.page, 2)
  assert.equal(second.items.length, 2)
  assert.equal(new Set([...idsOf(first), ...idsOf(second)]).size, 27)
})

test('detail memuat barang, penanda, pembatalan, dan hold', async () => {
  const { adminCookie, superadminCookie, ids, printed, admin } = await archiveSetup()
  const detailFor = async (cookie: string, id: string) => {
    const response = await call(detailRoute, { cookie, params: { id } })
    assert.equal(response.status, 200, await response.clone().text())
    return (await response.json()) as {
      number: string
      bytes: number
      sha256: string
      markers: Array<{ at: number; text: string }>
      items: Array<{ product: string; variant: string; bn: string; ed: string; qty: number; scanned: number | null }>
      cancellation: { by: string; reason: string; at: string } | null
      hold: { by: string; role: string; at: string } | null
      canReleaseHold: boolean
    }
  }
  const cancelled = await detailFor(adminCookie, ids.cancelled)
  assert.deepEqual(cancelled.markers, [{ at: 1500, text: 'Scan produk' }])
  assert.deepEqual(cancelled.cancellation, { by: admin.name, reason: 'isi tertukar', at: at(1.5).toISOString() })
  assert.deepEqual(cancelled.items, [{ product: 'Probiomax', variant: '500 ml', bn: printed[1]!.bn, ed: printed[1]!.ed, qty: printed[1]!.qty, scanned: printed[1]!.qty }])
  assert.equal(cancelled.bytes, 2048)
  assert.equal(cancelled.hold, null)
  const heldForAdmin = await detailFor(adminCookie, ids.held)
  assert.equal(heldForAdmin.hold?.role, 'superadmin')
  assert.equal(heldForAdmin.canReleaseHold, false)
  assert.equal((await detailFor(superadminCookie, ids.held)).canReleaseHold, true)
})

test('rekaman produsen lain tidak ditemukan', async () => {
  const { binaId, ids, staffCookie } = await archiveSetup()
  const binaAdmin = await signedIn('admin', 'Admin Bina', binaId)
  const response = await call(detailRoute, { cookie: binaAdmin.cookie, params: { id: ids.manual } })
  assert.equal(await errorCode(response), 'NOT_FOUND')
  assert.equal(await errorMessage(response), 'Rekaman tidak ditemukan.')
  assert.equal((await list(binaAdmin.cookie, { produsen: (await contextOf(staffCookie)).producer!.id })).total, 1)
  assert.equal((await call(listRoute, { cookie: staffCookie })).status, 403)
  assert.equal((await call(detailRoute, { cookie: staffCookie, params: { id: ids.manual } })).status, 403)
})

const keysOf = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(keysOf)
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, inner]) => [key, ...keysOf(inner)])
  return []
}

test('harga tidak pernah ada di jawaban', async () => {
  const { adminCookie, ids } = await archiveSetup()
  const listed = await (await call(listRoute, { cookie: adminCookie })).json()
  const detail = await (await call(detailRoute, { cookie: adminCookie, params: { id: ids.manual } })).json()
  const keys = [...keysOf(listed), ...keysOf(detail)].map(key => key.toLowerCase())
  assert.equal(
    keys.some(key => key.includes('price') || key.includes('harga')),
    false,
  )
})

test('kode kardus di alamat membuka rekaman terbaru kardus itu dalam cakupan', async () => {
  const { adminCookie, staff, printed, ids, binaId } = await archiveSetup()
  const repacked = await packOne(staff, printed[1]!, at(4))
  const admin = await contextOf(adminCookie)
  assert.equal(await latestRecordingOfCarton(admin, 'CNTG-26-0001-002'), await recordingOf(repacked.id))
  assert.notEqual(await latestRecordingOfCarton(admin, 'cntg-26-0001-002'), ids.cancelled)
  assert.equal(await latestRecordingOfCarton(admin, 'CNTG-26-0001-001'), ids.manual)
  assert.equal(await latestRecordingOfCarton(admin, 'BINA-26-0007-001'), null)
  assert.equal(await latestRecordingOfCarton(admin, 'tidak-ada'), null)
  const binaAdmin = await contextOf((await signedIn('admin', 'Admin Bina', binaId)).cookie)
  assert.equal(await latestRecordingOfCarton(binaAdmin, 'CNTG-26-0001-001'), null)
})
