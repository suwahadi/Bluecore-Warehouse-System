import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { eq, sql } from 'drizzle-orm'
import { POST as deliverRoute } from '@/app/api/v1/shipments/[id]/deliver/route'
import { GET as fileRoute } from '@/app/api/v1/shipments/[id]/files/[fileId]/route'
import { AppError } from '@/domain/errors'
import type { RequestMeta } from '@/server/audit'
import { config } from '@/server/config'
import { db } from '@/server/db/client'
import { auditEvents, shipmentFiles, shipments } from '@/server/db/schema'
import { listPurchaseOrders, purchaseOrderDetail } from '@/server/services/po-service'
import { deliverShipment, shipmentFile } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { storedPurchaseOrders } from '@/server/services/stored-po-service'
import { diskEvidenceStore, type EvidenceStore } from '@/server/storage/evidence'
import { s3EvidenceStore } from '@/server/storage/evidence-s3'
import { fakeS3 } from '../support/fake-s3'
import { PACKING_NOW } from '../support/packing'
import { deliverForm, EXE_BYTES, PDF_BYTES, PNG_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { signedIn } from './flows'
import { call, createProducer, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000023', ip: '10.0.0.23', userAgent: 'integration-test' }
const MISMATCH = 'Pilihan kardus tidak cocok dengan surat jalan. Muat ulang halaman.'

const evidenceRoot = (): string => {
  const root = config().suratJalanDir
  assert.ok(root)
  return root
}

const storedFiles = async (): Promise<string[]> => {
  const entries = await readdir(evidenceRoot(), { recursive: true, withFileTypes: true }).catch(() => [])
  return entries.filter(entry => entry.isFile()).map(entry => entry.name)
}

const printedPo2 = async () => {
  const setup = await shippingSetup()
  const { shipment } = await printShipment(setup.admin, { poIds: [setup.po2.id], note: null }, meta, PACKING_NOW)
  const detail = await shipmentDetail(setup.admin, shipment.id)
  const cartonIds = detail.pos[0]?.cartons.map(carton => carton.id) ?? []
  return { ...setup, shipment, cartonIds }
}

const pdf = (name = 'surat.pdf') => ({ name, bytes: PDF_BYTES })

test('validasi sebagian: dicentang Terkirim, tidak dicentang kembali Selesai packing dan bisa masuk surat jalan baru', async () => {
  const { admin, po2, shipment, cartonIds } = await printedPo2()
  const result = await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds: cartonIds.slice(0, 3), note: 'Dua kardus tertinggal', files: [pdf()] }, meta, PACKING_NOW)
  assert.equal(result.delivered, 3)
  assert.equal(result.returned, 2)
  assert.equal(result.shipment.status, 'terkirim')
  assert.deepEqual(result.shipment.cartons, { printed: 5, delivered: 3, open: 0, withdrawn: 0 })
  assert.equal(result.shipment.delivered?.note, 'Dua kardus tertinggal')
  const rows = (await purchaseOrderDetail(admin, po2.id, PACKING_NOW)).job?.cartons ?? []
  assert.deepEqual(
    rows.map(row => [row.index, row.status, row.shipment]),
    [
      [1, 'Terkirim', shipment.number],
      [2, 'Terkirim', shipment.number],
      [3, 'Terkirim', shipment.number],
      [4, 'Selesai packing', null],
      [5, 'Selesai packing', null],
    ],
  )
  const next = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  assert.equal(next.sheet.rows[0]?.cartons, '4–5/5')
})

test('PO menjadi Terkirim hanya bila semua kardusnya Terkirim', async () => {
  const { admin, po, po2, shipment, cartonIds } = await printedPo2()
  await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds: cartonIds.slice(0, 3), note: null, files: [pdf()] }, meta, PACKING_NOW)
  const next = await printShipment(admin, { poIds: [po2.id], note: null }, meta, PACKING_NOW)
  const rest = (await shipmentDetail(admin, next.shipment.id)).pos[0]?.cartons.map(carton => carton.id) ?? []
  await deliverShipment(admin, next.shipment.id, { reading: readingOf(next.shipment.number), version: next.shipment.version, cartonIds: rest, note: null, files: [pdf()] }, meta, PACKING_NOW)
  await printShipment(admin, { poIds: [po.id], note: null }, meta, PACKING_NOW)
  const listed = await listPurchaseOrders(admin, PACKING_NOW)
  assert.equal(listed.some(item => item.id === po2.id), false)
  assert.deepEqual((await storedPurchaseOrders(admin, PACKING_NOW)).map(item => [item.kind, item.id]), [['selesai', po2.id]])
  assert.equal((await purchaseOrderDetail(admin, po2.id, PACKING_NOW)).status, 'Terkirim')
  assert.notEqual(listed.find(item => item.id === po.id)?.status, 'Terkirim')
})

test('file wajib, paling banyak lima, 10 MB per file, dan jenis dari byte awal', async () => {
  const { adminCookie, shipment, cartonIds } = await printedPo2()
  const send = (files: Array<{ name: string; bytes: Uint8Array }>) =>
    call(deliverRoute, { method: 'POST', cookie: adminCookie, params: { id: shipment.id }, form: deliverForm({ number: shipment.number, version: shipment.version, cartonIds, files }) })
  const big = new Uint8Array(10 * 1024 * 1024 + 1)
  big.set(PDF_BYTES)
  const cases: Array<[Array<{ name: string; bytes: Uint8Array }>, string]> = [
    [[], 'Pilih file surat jalan bertanda tangan.'],
    [Array.from({ length: 6 }, (_, at) => pdf(`${at}.pdf`)), 'Paling banyak 5 file.'],
    [[{ name: 'besar.pdf', bytes: big }], 'File besar.pdf terlalu besar. Paling besar 10 MB.'],
    [[{ name: 'surat.pdf', bytes: EXE_BYTES }], 'surat.pdf: hanya PDF atau foto (PNG/JPG) yang bisa disimpan.'],
  ]
  for (const [files, message] of cases) {
    const response = await send(files)
    assert.equal(response.status, 400, message)
    assert.equal(await errorMessage(response), message)
  }
  assert.deepEqual(await storedFiles(), [])
})

test('file tersimpan dengan sha256, validation_no 1, dan path dari server', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW)
  const [file] = await db().select().from(shipmentFiles).where(eq(shipmentFiles.shipmentId, shipment.id))
  assert.ok(file)
  assert.match(file.storedPath, /^CNTG\/2026-11\/[0-9a-f-]{36}\.pdf$/)
  assert.equal(file.validationNo, 1)
  assert.equal(file.mime, 'application/pdf')
  assert.equal(file.sha256, createHash('sha256').update(PDF_BYTES).digest('hex'))
  assert.deepEqual(await storedFiles(), [path.basename(file.storedPath)])
  const [row] = await db().select({ validationNo: shipments.validationNo, version: shipments.version }).from(shipments).where(eq(shipments.id, shipment.id))
  assert.deepEqual(row, { validationNo: 1, version: shipment.version + 1 })
})

test('semua file permintaan dihapus bila penulisan file kedua gagal', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  const disk = diskEvidenceStore(evidenceRoot())
  let writes = 0
  const failing: EvidenceStore = {
    write: async (relativePath, bytes) => {
      writes += 1
      if (writes === 2) throw new Error('disk penuh')
      await disk.write(relativePath, bytes)
    },
    read: disk.read,
    size: disk.size,
    remove: disk.remove,
  }
  await assert.rejects(deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf('a.pdf'), pdf('b.pdf')] }, meta, PACKING_NOW, failing), { message: 'disk penuh' })
  assert.deepEqual(await storedFiles(), [])
  const [row] = await db().select({ status: shipments.status }).from(shipments).where(eq(shipments.id, shipment.id))
  assert.equal(row?.status, 'siap_jalan')
})

test('Update ganda: hanya satu berhasil dan file permintaan yang kalah tidak tertinggal', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  const attempt = () => deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW)
  const results = await Promise.allSettled([attempt(), attempt()])
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected'])
  const rejected = results.find(result => result.status === 'rejected')
  assert.ok(rejected?.status === 'rejected' && rejected.reason instanceof AppError && ['VERSION_CONFLICT', 'VALIDATION_FAILED'].includes(rejected.reason.code))
  assert.equal((await storedFiles()).length, 1)
  assert.equal((await db().select().from(shipmentFiles)).length, 1)
})

test('isi file menentukan jenis: foto.PDF berisi PNG disimpan sebagai png', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [{ name: 'foto.PDF', bytes: PNG_BYTES }] }, meta, PACKING_NOW)
  const [file] = await db().select().from(shipmentFiles)
  assert.match(file?.storedPath ?? '', /\.png$/)
  assert.equal(file?.mime, 'image/png')
  assert.equal(file?.originalName, 'foto.PDF')
})

test('nama file asli berbahaya tidak menjadi path dan header unduhan sah', async () => {
  const { admin, adminCookie, shipment, cartonIds } = await printedPo2()
  const longName = `${'a'.repeat(246)}.pdf`
  const result = await deliverShipment(
    admin,
    shipment.id,
    { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [{ name: '../../rahasia "x".PDF', bytes: PNG_BYTES }, { name: longName, bytes: PDF_BYTES }] },
    meta,
    PACKING_NOW,
  )
  const rows = await db().select().from(shipmentFiles)
  const risky = rows.find(row => row.originalName.startsWith('../'))
  assert.ok(risky)
  assert.ok(risky.storedPath.startsWith('CNTG/2026-11/'))
  assert.equal(rows.find(row => row.originalName.startsWith('aaa'))?.originalName.length, 200)
  const response = await call(fileRoute, { cookie: adminCookie, params: { id: shipment.id, fileId: risky.id } })
  assert.equal(response.status, 200)
  const disposition = response.headers.get('content-disposition') ?? ''
  assert.ok(disposition.includes(`filename*=UTF-8''..%2F..%2Frahasia%20%22x%22.PDF`), disposition)
  assert.ok(disposition.includes('filename=".._.._rahasia _x_.PDF"'), disposition)
  assert.equal(result.shipment.files.length, 2)
})

test('akses file: tanpa login 401, Admin lain 404, Superadmin boleh, header inline nosniff private no-store', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  const result = await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW)
  const fileId = result.shipment.files[0]?.id ?? ''
  assert.equal(result.shipment.files[0]?.current, true)
  const params = { id: shipment.id, fileId }
  assert.equal((await call(fileRoute, { params })).status, 401)
  const otherId = await createProducer('LAIN', 'Produsen Lain')
  const other = await signedIn('admin', 'Admin Lain', otherId)
  assert.equal((await call(fileRoute, { cookie: other.cookie, params })).status, 404)
  const superadmin = await signedIn('superadmin', 'Superadmin Baca')
  const response = await call(fileRoute, { cookie: superadmin.cookie, params })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'application/pdf')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.ok((response.headers.get('content-disposition') ?? '').startsWith('inline;'))
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), PDF_BYTES)
})

test('file hilang dari disk menjawab 404 dengan pesan jelas', async () => {
  const { admin, adminCookie, shipment, cartonIds } = await printedPo2()
  const result = await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW)
  await rm(evidenceRoot(), { recursive: true, force: true })
  const response = await call(fileRoute, { cookie: adminCookie, params: { id: shipment.id, fileId: result.shipment.files[0]?.id ?? '' } })
  assert.equal(response.status, 404)
  assert.equal(await errorMessage(response), 'File surat jalan tidak ditemukan di server.')
})

test('sesi habis: unggah ditolak 401 sebelum body dibaca', async () => {
  let pulled = false
  const body = new ReadableStream<Uint8Array>(
    {
      pull() {
        pulled = true
        throw new Error('body tidak boleh dibaca')
      },
    },
    { highWaterMark: 0 },
  )
  const request = new Request('http://localhost/api/v1/shipments/x/deliver', {
    method: 'POST',
    headers: { origin: config().appOrigin, 'content-type': 'multipart/form-data; boundary=uji' },
    body,
    duplex: 'half',
  } as RequestInit & { duplex: 'half' })
  const response = await deliverRoute(request, { params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }) })
  assert.equal(response.status, 401)
  assert.equal(pulled, false)
})

test('pilihan kardus yang bukan milik surat jalan atau kosong ditolak', async () => {
  const { admin, shipment, packed1 } = await printedPo2()
  await assert.rejects(deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds: [packed1[0]!.id], note: null, files: [pdf()] }, meta, PACKING_NOW), { message: MISMATCH })
  await assert.rejects(deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds: [], note: null, files: [pdf()] }, meta, PACKING_NOW), {
    message: 'Centang minimal satu kardus. Bila tidak ada yang sampai, batalkan surat jalannya.',
  })
  assert.deepEqual(await storedFiles(), [])
})

test('Superadmin tidak bisa memvalidasi', async () => {
  const { superadminCtx, shipment, cartonIds } = await printedPo2()
  await assert.rejects(deliverShipment(superadminCtx, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW), (error: unknown) => error instanceof AppError && error.code === 'FORBIDDEN')
  const superadmin = await signedIn('superadmin', 'Superadmin Validasi')
  const response = await call(deliverRoute, { method: 'POST', cookie: superadmin.cookie, params: { id: shipment.id }, form: deliverForm({ number: shipment.number, version: shipment.version, cartonIds, files: [pdf()] }) })
  assert.equal(response.status, 403)
})

test('galat sesudah validasi tercatat membatalkan semuanya: tetap Siap jalan, tanpa baris file, tanpa file di disk', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  await db().update(shipments).set({ sheet: sql`json_object()` }).where(eq(shipments.id, shipment.id))
  await assert.rejects(deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW))
  const [record] = await db().select({ status: shipments.status, version: shipments.version }).from(shipments).where(eq(shipments.id, shipment.id))
  assert.deepEqual(record, { status: 'siap_jalan', version: shipment.version })
  assert.deepEqual(await db().select().from(shipmentFiles).where(eq(shipmentFiles.shipmentId, shipment.id)), [])
  assert.deepEqual(await storedFiles(), [])
})

const S3_SETTINGS = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'app' as const }

test('surat jalan di S3: tersimpan di bawah surat-jalan/ dan dibuka lewat aplikasi', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  const fake = fakeS3()
  const store = s3EvidenceStore(S3_SETTINGS, { requestHandler: fake.handler })
  await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW, store)
  const [file] = await db().select().from(shipmentFiles).where(eq(shipmentFiles.shipmentId, shipment.id))
  assert.ok(file)
  assert.deepEqual([...fake.objects.keys()], [`bucket/surat-jalan/${file.storedPath}`])
  assert.deepEqual(await storedFiles(), [])
  const opened = await shipmentFile(admin, shipment.id, file.id, meta, store)
  assert.deepEqual([...opened.bytes], [...PDF_BYTES])
  assert.equal(opened.mime, 'application/pdf')
})

test('objek surat jalan yang tidak ada di bucket dijawab tidak ditemukan', async () => {
  const { admin, shipment, cartonIds } = await printedPo2()
  const fake = fakeS3()
  const store = s3EvidenceStore(S3_SETTINGS, { requestHandler: fake.handler })
  await deliverShipment(admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW, store)
  const [file] = await db().select().from(shipmentFiles).where(eq(shipmentFiles.shipmentId, shipment.id))
  assert.ok(file)
  fake.objects.clear()
  await assert.rejects(shipmentFile(admin, shipment.id, file.id, meta, store), (error: unknown) => error instanceof AppError && error.code === 'NOT_FOUND' && error.message === 'File surat jalan tidak ditemukan di server.')
})

test('hasil pembacaan wajib dan nomornya harus sama dengan surat jalan, lalu dicatat di audit', async () => {
  const { admin, adminCookie, shipment, cartonIds } = await printedPo2()
  const missing = new FormData()
  missing.append('version', String(shipment.version))
  missing.append('cartonIds', JSON.stringify(cartonIds))
  missing.append('files', new File([new Uint8Array(PDF_BYTES)], 'surat.pdf'))
  const withoutReading = await call(deliverRoute, { method: 'POST', cookie: adminCookie, params: { id: shipment.id }, form: missing })
  assert.equal(withoutReading.status, 400)
  const body = (await withoutReading.json()) as { error: { fields?: Record<string, string> } }
  assert.equal(body.error.fields?.reading, 'Baca file surat jalan dulu sebelum Update.')
  const broken = await call(deliverRoute, { method: 'POST', cookie: adminCookie, params: { id: shipment.id }, form: deliverForm({ number: shipment.number, version: shipment.version, cartonIds, files: [pdf()], reading: '{"method":"foto"}' }) })
  assert.equal(broken.status, 400)
  assert.equal(await errorMessage(broken), 'Hasil pembacaan surat jalan tidak valid. Baca ulang file.')
  await assert.rejects(deliverShipment(admin, shipment.id, { reading: readingOf('SJ/CNTG/11-2026/009'), version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW), {
    message: `File yang dibaca adalah surat jalan SJ/CNTG/11-2026/009, bukan ${shipment.number}. Upload surat jalan yang benar.`,
  })
  await deliverShipment(admin, shipment.id, { reading: { method: 'ocr', pages: 2, number: shipment.number }, version: shipment.version, cartonIds, note: null, files: [pdf()] }, meta, PACKING_NOW)
  const [event] = await db().select({ after: auditEvents.after }).from(auditEvents).where(eq(auditEvents.action, 'shipment.delivered'))
  assert.deepEqual((event?.after as { reading?: unknown }).reading, { method: 'ocr', pages: 2, number: shipment.number })
})
