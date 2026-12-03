import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PATCH as patchProducerRoute } from '@/app/api/v1/producers/[id]/route'
import { GET as producersRoute, POST as createProducerRoute } from '@/app/api/v1/producers/route'
import type { RequestMeta } from '@/server/audit'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { loadSession } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { masterPoFile } from '../support/source-files'
import { superadminWithStepUp } from './flows'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { call, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000002', ip: '10.0.0.5', userAgent: 'integration-test' }

test('kode produsen harus tepat 4 huruf', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const response = await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'UJI2', name: 'Produsen Uji' } })
  assert.equal((await response.json()).error.fields.code, 'Kode produsen tepat 4 huruf, misalnya CNTG.')
})

test('nomor manufacturer dan nama label tersimpan', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const response = await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'cntg', name: 'Cantiga', manufacturerNo: 2, labelName: 'CV. CANTIGA' } })
  assert.equal(response.status, 201)
  const { producer } = await response.json()
  assert.deepEqual(
    [producer.code, producer.manufacturerNo, producer.labelName, producer.hasPurchaseOrders],
    ['CNTG', 2, 'CV. CANTIGA', false],
  )
})

test('nilai di luar batas ditolak dengan pesan jelas', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Produsen')
  const response = await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'CNTG', name: 'Cantiga', manufacturerNo: 100 } })
  const { error } = await response.json()
  assert.equal(error.fields.manufacturerNo, 'Nomor manufacturer 1 sampai 99.')
})

test('kode bisa diganti selama belum ada PO, lalu terkunci', async () => {
  const account = await superadminWithStepUp('Superadmin Produsen')
  const created = await (await call(createProducerRoute, { method: 'POST', cookie: account.cookie, body: { code: 'CNTA', name: 'Cantiga' } })).json()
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
  const created = await (await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'CNTG', name: 'Cantiga', manufacturerNo: 2, labelName: 'CV. CANTIGA' } })).json()
  const cleared = await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: created.producer.id }, body: { version: 1, manufacturerNo: null, labelName: null } })
  const { producer } = await cleared.json()
  assert.deepEqual([producer.manufacturerNo, producer.labelName], [null, null])
})

test('nomor manufacturer unik dan terkunci sesudah label kardus dicetak', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Manufacturer')
  const first = (await (await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'CNTG', name: 'Cantiga', manufacturerNo: 2 } })).json()) as { producer: { id: string } }
  const duplicate = await call(createProducerRoute, { method: 'POST', cookie, body: { code: 'TBBS', name: 'Tiga Berkah', manufacturerNo: 2 } })
  assert.equal(await errorCode(duplicate), 'DUPLICATE')
  const jobId = await markPrepared(first.producer.id, 'PO.001/CNTG/FLEXO/2026', { ...PROBIOMAX_SNAPSHOT }, (await loadSession(cookie))?.userId ?? '')
  await markPrinted(jobId, 1, 'CNTG-26-0001-001', null, (await loadSession(cookie))?.userId ?? '')
  const locked = await call(patchProducerRoute, { method: 'PATCH', cookie, params: { id: first.producer.id }, body: { version: 1, manufacturerNo: 3 } })
  assert.equal(await errorMessage(locked), 'Nomor manufacturer sudah dipakai di label kardus, jadi tidak bisa diubah.')
})
