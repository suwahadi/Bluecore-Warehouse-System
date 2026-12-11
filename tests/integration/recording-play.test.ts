import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import type { S3ClientConfig } from '@aws-sdk/client-s3'
import { eq } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { db } from '@/server/db/client'
import { auditEvents, recordings } from '@/server/db/schema'
import { GET as fileRoute, PUT as uploadRoute } from '@/app/api/v1/recordings/[id]/file/route'
import { PUT as holdRoute } from '@/app/api/v1/recordings/[id]/hold/route'
import { POST as playRoute } from '@/app/api/v1/recordings/[id]/play/route'
import { recordingFile } from '@/server/services/recording-play-service'
import { s3RecordingStore } from '@/server/storage/recordings-s3'
import { fakeS3 } from '../support/fake-s3'
import { contextOf, packOne, packingSetup } from '../support/packing'
import { signedIn } from './flows'
import { auditCount, call, createProducer, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const VIDEO = Uint8Array.from({ length: 2048 }, (_, index) => index % 251)
const DAY_MS = 24 * 60 * 60 * 1000
const RECENT = new Date(Date.now() - DAY_MS)

const recordedCarton = async (options: { upload?: boolean; container?: 'webm' | 'mp4' } = {}) => {
  const setup = await packingSetup()
  const carton = await packOne(setup.staff, setup.printed[0]!, RECENT, {}, options.container ? { container: options.container } : {})
  await db()
    .update(recordings)
    .set({ sha256: createHash('sha256').update(VIDEO).digest('hex') })
    .where(eq(recordings.cartonId, carton.id))
  const [row] = await db().select({ id: recordings.id }).from(recordings).where(eq(recordings.cartonId, carton.id))
  assert.ok(row)
  if (options.upload ?? true) {
    const uploaded = await call(uploadRoute, { method: 'PUT', cookie: setup.staffCookie, params: { id: row.id }, stream: { bytes: VIDEO } })
    assert.equal(uploaded.status, 200, await uploaded.clone().text())
  }
  const superadmin = await signedIn('superadmin', 'Superadmin Putar')
  return { ...setup, recordingId: row.id, superadminCookie: superadmin.cookie }
}

const fileOf = (cookie: string, id: string, range?: string) => call(fileRoute, { cookie, params: { id }, ...(range ? { headers: { range } } : {}) })

const hold = (cookie: string, id: string, value: boolean) => call(holdRoute, { method: 'PUT', cookie, params: { id }, body: { hold: value } })

const holdState = async (id: string) => {
  const [row] = await db().select({ heldBy: recordings.heldBy, heldRole: recordings.heldRole, heldAt: recordings.heldAt }).from(recordings).where(eq(recordings.id, id))
  return row
}

test('memutar rekaman tersimpan memberi tautan 15 menit dan dicatat audit', async () => {
  const { adminCookie, recordingId } = await recordedCarton()
  const before = Date.now()
  const response = await call(playRoute, { method: 'POST', cookie: adminCookie, params: { id: recordingId } })
  assert.equal(response.status, 200, await response.clone().text())
  const play = (await response.json()) as { url: string; expiresAt: string }
  assert.equal(play.url, `/api/v1/recordings/${recordingId}/file`)
  const lifetime = Date.parse(play.expiresAt) - before
  assert.ok(lifetime >= 899_000 && lifetime <= 905_000, String(lifetime))
  assert.equal(await auditCount('recording.viewed'), 1)
  const [audit] = await db().select({ targetId: auditEvents.targetId }).from(auditEvents).where(eq(auditEvents.action, 'recording.viewed'))
  assert.equal(audit?.targetId, recordingId)
})

test('rekaman yang belum diunggah tidak bisa diputar', async () => {
  const { adminCookie, recordingId } = await recordedCarton({ upload: false })
  const response = await call(playRoute, { method: 'POST', cookie: adminCookie, params: { id: recordingId } })
  assert.equal(response.status, 400)
  assert.equal(await errorMessage(response), 'Video belum tersedia untuk diputar.')
  assert.equal(await auditCount('recording.viewed'), 0)
  assert.equal(await errorCode(await fileOf(adminCookie, recordingId)), 'NOT_FOUND')
})

test('file dilayani utuh dan per rentang untuk lompat waktu', async () => {
  const { adminCookie, superadminCookie, recordingId } = await recordedCarton()
  const full = await fileOf(adminCookie, recordingId)
  assert.equal(full.status, 200)
  assert.equal(full.headers.get('content-type'), 'video/webm')
  assert.equal(full.headers.get('content-length'), '2048')
  assert.equal(full.headers.get('accept-ranges'), 'bytes')
  assert.equal(full.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), VIDEO)
  const middle = await fileOf(superadminCookie, recordingId, 'bytes=100-199')
  assert.equal(middle.status, 206)
  assert.equal(middle.headers.get('content-range'), 'bytes 100-199/2048')
  assert.equal(middle.headers.get('content-length'), '100')
  assert.deepEqual(new Uint8Array(await middle.arrayBuffer()), VIDEO.slice(100, 200))
  const tail = await fileOf(adminCookie, recordingId, 'bytes=2000-')
  assert.equal(tail.status, 206)
  assert.equal(tail.headers.get('content-range'), 'bytes 2000-2047/2048')
  assert.deepEqual(new Uint8Array(await tail.arrayBuffer()), VIDEO.slice(2000))
  const beyond = await fileOf(adminCookie, recordingId, 'bytes=5000-')
  assert.equal(beyond.status, 416)
  assert.equal(beyond.headers.get('content-range'), 'bytes */2048')
  assert.equal(await auditCount('recording.viewed'), 0)
})

test('Admin produsen lain tidak bisa memutar atau membuka file', async () => {
  const { recordingId, staffCookie } = await recordedCarton()
  const binaAdmin = await signedIn('admin', 'Admin Bina', await createProducer('BINA', 'Bina'))
  assert.equal(await errorCode(await call(playRoute, { method: 'POST', cookie: binaAdmin.cookie, params: { id: recordingId } })), 'NOT_FOUND')
  assert.equal(await errorCode(await fileOf(binaAdmin.cookie, recordingId)), 'NOT_FOUND')
  assert.equal(await errorCode(await fileOf(staffCookie, recordingId)), 'FORBIDDEN')
})

test('tanda Superadmin hanya dilepas Superadmin, tanda Admin bisa dilepas Admin produsennya', async () => {
  const { adminCookie, admin, superadminCookie, recordingId } = await recordedCarton()
  const bySuperadmin = await hold(superadminCookie, recordingId, true)
  assert.equal(bySuperadmin.status, 200, await bySuperadmin.clone().text())
  const detail = (await bySuperadmin.json()) as { held: boolean; hold: { role: string } | null; canReleaseHold: boolean }
  assert.equal(detail.held, true)
  assert.equal(detail.hold?.role, 'superadmin')
  const refused = await hold(adminCookie, recordingId, false)
  assert.equal(refused.status, 403)
  assert.equal(await errorMessage(refused), 'Tanda ini dipasang Superadmin dan hanya bisa dilepas Superadmin.')
  assert.equal((await holdState(recordingId))?.heldRole, 'superadmin')
  assert.equal((await hold(superadminCookie, recordingId, false)).status, 200)
  assert.deepEqual(await holdState(recordingId), { heldBy: null, heldRole: null, heldAt: null })
  assert.equal((await hold(adminCookie, recordingId, true)).status, 200)
  assert.equal((await holdState(recordingId))?.heldRole, 'admin')
  assert.equal((await hold(adminCookie, recordingId, false)).status, 200)
  assert.equal((await hold(adminCookie, recordingId, true)).status, 200)
  const releasedBySuperadmin = await hold(superadminCookie, recordingId, false)
  assert.equal(releasedBySuperadmin.status, 200)
  assert.equal(((await releasedBySuperadmin.json()) as { held: boolean }).held, false)
  assert.equal(await auditCount('recording.hold_set'), 3)
  assert.equal(await auditCount('recording.hold_released'), 3)
  const releases = await db().select({ before: auditEvents.before, actor: auditEvents.actorUserId }).from(auditEvents).where(eq(auditEvents.action, 'recording.hold_released'))
  assert.ok(releases.some(release => JSON.stringify(release.before) === JSON.stringify({ heldBy: admin.userId, heldRole: 'admin' })))
})

test('memasang tanda yang sudah ada tidak mengganti pemasangnya', async () => {
  const { adminCookie, admin, superadminCookie, recordingId } = await recordedCarton()
  assert.equal((await hold(adminCookie, recordingId, true)).status, 200)
  const first = await holdState(recordingId)
  assert.equal((await hold(superadminCookie, recordingId, true)).status, 200)
  assert.deepEqual(await holdState(recordingId), first)
  assert.equal(first?.heldBy, admin.userId)
  assert.equal(await auditCount('recording.hold_set'), 1)
  assert.equal((await hold(adminCookie, recordingId, false)).status, 200)
  assert.equal((await hold(adminCookie, recordingId, false)).status, 200)
  assert.equal(await auditCount('recording.hold_released'), 1)
})

test('rekaman yang sudah terhapus masa simpan tidak bisa ditandai', async () => {
  const { adminCookie, recordingId } = await recordedCarton()
  await db().update(recordings).set({ purgedAt: new Date() }).where(eq(recordings.id, recordingId))
  const response = await hold(adminCookie, recordingId, true)
  assert.equal(response.status, 400)
  assert.equal(await errorMessage(response), 'Video rekaman ini sudah terhapus karena melewati masa simpan.')
  assert.equal((await holdState(recordingId))?.heldAt, null)
})

test('Staf tidak bisa menandai', async () => {
  const { staffCookie, recordingId } = await recordedCarton()
  assert.equal((await hold(staffCookie, recordingId, true)).status, 403)
  assert.equal((await holdState(recordingId))?.heldAt, null)
})

const S3_SETTINGS = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'app' as const }

const storageKeyOf = async (id: string): Promise<string> => {
  const [row] = await db().select({ storageKey: recordings.storageKey }).from(recordings).where(eq(recordings.id, id))
  assert.ok(row?.storageKey)
  return row.storageKey
}

test('video di S3 mode app dilayani aplikasi per rentang, termasuk rentang akhiran', async () => {
  const { adminCookie, recordingId } = await recordedCarton()
  const ctx = await contextOf(adminCookie)
  const fake = fakeS3()
  const store = s3RecordingStore(S3_SETTINGS, { requestHandler: fake.handler })
  await store.put(await storageKeyOf(recordingId), Readable.from([VIDEO]), VIDEO.byteLength)
  const suffix = await recordingFile(ctx, recordingId, 'bytes=-3', store)
  assert.equal(suffix.status, 206)
  assert.equal(suffix.headers.get('content-range'), 'bytes 2045-2047/2048')
  assert.deepEqual(new Uint8Array(await suffix.arrayBuffer()), VIDEO.slice(2045))
  const toEnd = await recordingFile(ctx, recordingId, 'bytes=2046-', store)
  assert.equal(toEnd.headers.get('content-range'), 'bytes 2046-2047/2048')
  assert.deepEqual(new Uint8Array(await toEnd.arrayBuffer()), VIDEO.slice(2046))
  const whole = await recordingFile(ctx, recordingId, null, store)
  assert.equal(whole.status, 200)
  assert.deepEqual(new Uint8Array(await whole.arrayBuffer()), VIDEO)
})

test('S3 yang mati saat video diputar menjadi galat server, bukan video belum tersedia', async () => {
  const { adminCookie, recordingId } = await recordedCarton()
  const ctx = await contextOf(adminCookie)
  const refused = { handle: async () => { throw Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3900'), { code: 'ECONNREFUSED' }) }, updateHttpClientConfig: () => undefined, httpHandlerConfigs: () => ({}) } as unknown as NonNullable<S3ClientConfig['requestHandler']>
  const down = s3RecordingStore(S3_SETTINGS, { requestHandler: refused })
  await assert.rejects(recordingFile(ctx, recordingId, 'bytes=0-1', down), error => !(error instanceof AppError && error.code === 'NOT_FOUND'))
})

test('rekaman mp4 dilayani sebagai video/mp4, utuh dan per rentang', async () => {
  const { adminCookie, recordingId } = await recordedCarton({ container: 'mp4' })
  const full = await fileOf(adminCookie, recordingId)
  assert.equal(full.status, 200)
  assert.equal(full.headers.get('content-type'), 'video/mp4')
  assert.deepEqual(new Uint8Array(await full.arrayBuffer()), VIDEO)
  const middle = await fileOf(adminCookie, recordingId, 'bytes=100-199')
  assert.equal(middle.status, 206)
  assert.equal(middle.headers.get('content-type'), 'video/mp4')
})
