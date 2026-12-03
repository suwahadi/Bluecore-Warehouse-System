import { test } from 'node:test'
import assert from 'node:assert/strict'
import { POST as importRoute } from '@/app/api/v1/data-sources/[source]/imports/route'
import { POST as applyRoute } from '@/app/api/v1/data-sources/[source]/imports/[id]/apply/route'
import { GET as versionsRoute } from '@/app/api/v1/data-sources/[source]/versions/route'
import { GET as listSourcesRoute } from '@/app/api/v1/data-sources/route'
import { GET as versionRowsRoute } from '@/app/api/v1/data-sources/[source]/versions/[n]/route'
import { GET as historyRoute } from '@/app/api/v1/data-sources/history/route'
import { GET as purchaseOrdersRoute } from '@/app/api/v1/purchase-orders/route'
import { GET as auditRoute } from '@/app/api/v1/audit-events/route'
import { db } from '@/server/db/client'
import { auditEvents } from '@/server/db/schema'
import { config } from '@/server/config'
import { SESSION_COOKIE } from '@/server/sessions'
import { CANTIGA_ORDERS, masterPoFile, kodeFile, PRICE } from '../support/source-files'
import { signedIn, superadminWithStepUp } from './flows'
import { call, createProducer, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

test('unggah file rusak dijawab pesan jelas, bukan galat server', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Unggah')
  const response = await call(importRoute, { method: 'POST', cookie, params: { source: 'po' }, upload: { name: 'rusak.xlsx', bytes: new TextEncoder().encode('bukan zip') } })
  assert.equal(response.status, 400)
  assert.equal(await errorMessage(response), 'File tidak bisa dibaca. Pastikan file Excel tidak rusak.')
})

test('unggah di atas 80 MB ditolak sebelum dibaca', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Besar')
  const response = await call(importRoute, { method: 'POST', cookie, params: { source: 'po' }, upload: { name: 'besar.xlsx', bytes: new Uint8Array(80 * 1024 * 1024 + 1) } })
  assert.equal(response.status, 413)
  assert.equal(await errorMessage(response), 'File lebih dari 80 MB.')
})

test('unggah tanpa nama file atau bukan octet-stream ditolak', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Format')
  const json = await call(importRoute, { method: 'POST', cookie, params: { source: 'kode' }, body: { file: 'x' } })
  assert.equal(await errorMessage(json), 'Kirim file sebagai application/octet-stream.')
  const nameless = await call(importRoute, { method: 'POST', cookie, params: { source: 'kode' }, upload: { name: ' ', bytes: kodeFile().bytes } })
  assert.equal(await errorMessage(nameless), 'Nama file wajib dikirim.')
})

test('Admin tidak bisa membuka sumber data', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const admin = await signedIn('admin', 'Admin Cantiga', producerId)
  assert.equal(await errorCode(await call(listSourcesRoute, { cookie: admin.cookie })), 'FORBIDDEN')
})

test('simpan impor tanpa konfirmasi password ditolak 403', async () => {
  const { cookie } = await signedIn('superadmin', 'Superadmin Lupa Konfirmasi')
  const upload = await call(importRoute, { method: 'POST', cookie, params: { source: 'kode' }, upload: kodeFile() })
  assert.equal(upload.status, 201)
  const { review } = await upload.json()
  const response = await call(applyRoute, { method: 'POST', cookie, params: { source: 'kode', id: review.id }, body: {} })
  assert.equal(response.status, 403)
  assert.equal(await errorCode(response), 'STEP_UP_REQUIRED')
})

test('sumber yang tidak dikenal dan nomor versi bukan angka dijawab NOT_FOUND', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Jalur')
  assert.equal(await errorCode(await call(versionsRoute, { cookie, params: { source: 'harga' } })), 'NOT_FOUND')
  assert.equal(await errorCode(await call(applyRoute, { method: 'POST', cookie, params: { source: 'kode', id: 'bukan-id' }, body: {} })), 'NOT_FOUND')
})

test('unggah chunked tanpa content-length berhenti dibaca begitu melewati 80 MB', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Chunked')
  let pulled = 0
  const chunk = new Uint8Array(1024 * 1024)
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled++
      if (pulled > 120) controller.close()
      else controller.enqueue(chunk)
    },
  })
  const headers = new Headers({ origin: config().appOrigin, cookie: `${SESSION_COOKIE}=${cookie}`, 'content-type': 'application/octet-stream', 'x-file-name': 'besar.xlsx', 'x-forwarded-for': '10.0.0.5' })
  const request = new Request(new URL('/api/v1/data-sources/po/imports', config().appOrigin), { method: 'POST', headers, body, duplex: 'half' } as RequestInit)
  const response = await importRoute(request, { params: Promise.resolve({ source: 'po' }) })
  assert.equal(await errorCode(response), 'PAYLOAD_TOO_LARGE')
  assert.ok(pulled < 90, `potongan yang dibaca: ${pulled}`)
})

test('angka harga tidak muncul di jawaban API maupun catatan audit', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Harga')
  await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const upload = await call(importRoute, { method: 'POST', cookie, params: { source: 'po' }, upload: masterPoFile() })
  const uploadText = await upload.text()
  const { review } = JSON.parse(uploadText) as { review: { id: string } }
  const responses = [uploadText]
  for (const response of [
    await call(applyRoute, { method: 'POST', cookie, params: { source: 'po', id: review.id }, body: {} }),
    await call(listSourcesRoute, { cookie }),
    await call(versionsRoute, { cookie, params: { source: 'po' } }),
    await call(versionRowsRoute, { cookie, params: { source: 'po', n: '1' } }),
    await call(historyRoute, { cookie }),
    await call(purchaseOrdersRoute, { cookie }),
    await call(auditRoute, { cookie }),
  ]) {
    assert.ok(response.ok, String(response.status))
    responses.push(await response.text())
  }
  responses.push(JSON.stringify(await db().select().from(auditEvents)))
  for (const text of responses) assert.doesNotMatch(text, new RegExp(String(PRICE)))
})

test('Simpan Master PO lewat route menerima replace di atas 64 KB', async () => {
  const { cookie } = await superadminWithStepUp('Superadmin Body')
  await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const first = JSON.parse(await (await call(importRoute, { method: 'POST', cookie, params: { source: 'po' }, upload: masterPoFile() })).text()) as { review: { id: string } }
  assert.ok((await call(applyRoute, { method: 'POST', cookie, params: { source: 'po', id: first.review.id }, body: {} })).ok)
  const second = JSON.parse(await (await call(importRoute, { method: 'POST', cookie, params: { source: 'po' }, upload: masterPoFile([{ ...CANTIGA_ORDERS[0]!, qty: 400 }, CANTIGA_ORDERS[1]!]) })).text()) as { review: { id: string } }
  const replace = Array.from({ length: 3000 }, (_, index) => `x${index}`.padEnd(100, 'x'))
  assert.equal(
    await errorMessage(await call(applyRoute, { method: 'POST', cookie, params: { source: 'po', id: second.review.id }, body: { replace } })),
    'Pilihan Ganti tidak cocok dengan hasil periksa. Tutup, lalu periksa lagi.',
  )
})
