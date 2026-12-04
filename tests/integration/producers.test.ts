import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import { PATCH as patchProducerRoute } from '@/app/api/v1/producers/[id]/route'
import { GET as producersRoute, POST as createProducerRoute } from '@/app/api/v1/producers/route'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { auditEvents } from '@/server/db/schema'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { loadSession } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { masterPoFile } from '../support/source-files'
import { signedIn, superadminWithStepUp } from './flows'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { call, createProducer, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000002', ip: '10.0.0.5', userAgent: 'integration-test' }

test('kode produsen harus tepat 4 huruf', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const response = await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'UJI2', name: 'Produsen Uji' } })
  assert.equal((await response.json()).error.fields.code, 'Kode produsen tepat 4 huruf, misalnya CNTG.')
})

test('nomor manufacturer dan nama label tersimpan', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const response = await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'cntg', name: 'Cantiga', manufacturerNo: 2, labelName: 'CV. CANTIGA' } })
  assert.equal(response.status, 201)
  const { producer } = await response.json()
  assert.deepEqual(
    [producer.code, producer.manufacturerNo, producer.labelName, producer.hasPurchaseOrders],
    ['CNTG', 2, 'CV. CANTIGA', false],
  )
})

test('nilai di luar batas ditolak dengan pesan jelas', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const response = await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'CNTG', name: 'Cantiga', manufacturerNo: 100 } })
  const { error } = await response.json()
  assert.equal(error.fields.manufacturerNo, 'Nomor manufacturer 1 sampai 99.')
})

test('kode bisa diganti selama belum ada PO, lalu terkunci', async () => {
  const account = await superadminWithStepUp('Superadmin Produsen')
  const created = await (await call(createProducerRoute, { method: 'POST', cookie: account.cookie, body: { note: 'produsen baru', code: 'CNTA', name: 'Cantiga' } })).json()
  const renamed = await call(patchProducerRoute, { method: 'PATCH', cookie: account.cookie, params: { id: created.producer.id }, body: { version: 1, code: 'cntg', labelName: 'CV. CANTIGA' } })
  assert.equal(renamed.status, 200)
  assert.equal((await renamed.json()).producer.code, 'CNTG')
  const ctx = await loadSession(account.cookie)
  assert.ok(ctx)
  const review = await startImport(ctx, 'po', masterPoFile())
  await applyImport(ctx, 'po', review.id, { note: null, replace: replaceableKeys(review) }, meta)
  const listed = await (await call(producersRoute, { cookie: account.cookie })).json()
  assert.equal(listed.items[0].hasPurchaseOrders, true)
  const locked = await call(patchProducerRoute, { method: 'PATCH', cookie: account.cookie, params: { id: created.producer.id }, body: { version: 2, code: 'CNTB' } })
  assert.equal((await locked.json()).error.fields.code, 'Kode dipakai di nomor PO dan kode kardus, jadi tidak bisa diubah.')
})

test('nilai kosong dikirim null menghapus nomor manufacturer dan nama label', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const created = await (await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'CNTG', name: 'Cantiga', manufacturerNo: 2, labelName: 'CV. CANTIGA' } })).json()
  const cleared = await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: created.producer.id }, body: { version: 1, manufacturerNo: null, labelName: null } })
  const { producer } = await cleared.json()
  assert.deepEqual([producer.manufacturerNo, producer.labelName], [null, null])
})

test('nomor manufacturer unik dan terkunci sesudah label kardus dicetak', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Manufacturer')
  const first = (await (await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'CNTG', name: 'Cantiga', manufacturerNo: 2 } })).json()) as { producer: { id: string } }
  const duplicate = await call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', code: 'TBBS', name: 'Tiga Berkah', manufacturerNo: 2 } })
  assert.equal(await errorCode(duplicate), 'DUPLICATE')
  const jobId = await markPrepared(first.producer.id, 'PO.001/CNTG/FLEXO/2026', { ...PROBIOMAX_SNAPSHOT }, (await loadSession(cookie))?.userId ?? '')
  await markPrinted(jobId, 1, 'CNTG-26-0001-001', null, (await loadSession(cookie))?.userId ?? '')
  const locked = await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: first.producer.id }, body: { version: 1, manufacturerNo: 3 } })
  assert.equal(await errorMessage(locked), 'Nomor manufacturer sudah dipakai di label kardus, jadi tidak bisa diubah.')
})

test('tambah produsen wajib konfirmasi password dan catatan; catatan masuk audit', async () => {
  const plain = await signedIn('superadmin', 'Superadmin Belum Konfirmasi')
  assert.equal(await errorCode(await call(createProducerRoute, { method: 'POST', cookie: plain.cookie, body: { code: 'CNTG', name: 'Cantiga', note: 'produsen baru' } })), 'STEP_UP_REQUIRED')
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const noNote = await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'CNTG', name: 'Cantiga' } })
  assert.equal((await noNote.json()).error.fields.note, 'Isi catatan perubahan.')
  assert.equal((await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'CNTG', name: 'Cantiga', note: 'produsen baru' } })).status, 201)
  const [row] = await db().select({ reason: auditEvents.reason }).from(auditEvents).where(eq(auditEvents.action, 'producer.created'))
  assert.equal(row?.reason, 'produsen baru')
})

test('nomor manufacturer otomatis tertinggi + 1 dan berhenti di 88; null eksplisit tetap kosong', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  await createProducer('TBBS', 'Tiga Berkah', 'active', { manufacturerNo: 6 })
  const post = async (body: Record<string, unknown>) => call(createProducerRoute, { method: 'POST', cookie, body: { note: 'produsen baru', ...body } })
  assert.equal((await (await post({ code: 'CNTG', name: 'Cantiga' })).json()).producer.manufacturerNo, 7)
  assert.equal((await (await post({ code: 'KOSO', name: 'Tanpa Nomor', manufacturerNo: null })).json()).producer.manufacturerNo, null)
  await createProducer('DLPN', 'Delapan Delapan', 'active', { manufacturerNo: 88 })
  const full = await post({ code: 'PENU', name: 'Penuh' })
  assert.deepEqual([full.status, (await full.json()).error.fields.manufacturerNo], [400, 'Isi nomor manufacturer. Nomor otomatis hanya sampai 88.'])
})

test('nama produsen tidak boleh kembar tanpa membedakan huruf besar-kecil, kecuali dirinya sendiri', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const post = async (code: string, name: string) => call(createProducerRoute, { method: 'POST', cookie, body: { code, name, note: 'produsen baru' } })
  const cantiga = (await (await post('CNTG', 'Cantiga')).json()).producer
  const twin = await post('CNTB', '  CANTIGA ')
  assert.deepEqual([twin.status, (await twin.json()).error.fields.name], [409, 'CANTIGA sudah ada.'])
  const tiga = (await (await post('TBBS', 'Tiga Berkah')).json()).producer
  const rename = await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: tiga.id }, body: { version: tiga.version, name: 'cantiga' } })
  assert.equal((await rename.json()).error.fields.name, 'cantiga sudah ada.')
  const ownCase = await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: cantiga.id }, body: { version: cantiga.version, name: 'CANTIGA' } })
  assert.equal(ownCase.status, 200)
})
