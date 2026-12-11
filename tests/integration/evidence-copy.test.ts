import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { eq } from 'drizzle-orm'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { shipmentFiles } from '@/server/db/schema'
import { copyEvidenceFiles } from '@/server/services/evidence-copy-service'
import { deliverShipment } from '@/server/services/shipment-delivery-service'
import { printShipment, shipmentDetail } from '@/server/services/shipment-service'
import { diskEvidenceStore } from '@/server/storage/evidence'
import { s3EvidenceStore } from '@/server/storage/evidence-s3'
import { fakeS3 } from '../support/fake-s3'
import { PACKING_NOW } from '../support/packing'
import { PDF_BYTES, readingOf, shippingSetup } from '../support/shipping'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000031', ip: '10.0.0.31', userAgent: 'integration-test' }

const S3_SETTINGS = { endpoint: 'https://s3.example.test', region: 'auto', bucket: 'bucket', accessKeyId: 'kunci', secretAccessKey: 'rahasia', forcePathStyle: true, playback: 'app' as const }

const deliveredOnDisk = async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'salin-sj-'))
  const from = diskEvidenceStore(root)
  const setup = await shippingSetup()
  const { shipment } = await printShipment(setup.admin, { poIds: [setup.po2.id], note: null }, meta, PACKING_NOW)
  const cartonIds = (await shipmentDetail(setup.admin, shipment.id)).pos[0]?.cartons.map(carton => carton.id) ?? []
  const files = ['baik.pdf', 'rusak.pdf', 'hilang.pdf'].map(name => ({ name, bytes: PDF_BYTES }))
  await deliverShipment(setup.admin, shipment.id, { reading: readingOf(shipment.number), version: shipment.version, cartonIds, note: null, files }, meta, PACKING_NOW, from)
  const rows = await db().select().from(shipmentFiles).where(eq(shipmentFiles.shipmentId, shipment.id))
  const byName = (name: string) => {
    const row = rows.find(item => item.originalName === name)
    assert.ok(row)
    return row
  }
  const good = byName('baik.pdf')
  const corrupted = byName('rusak.pdf')
  const absent = byName('hilang.pdf')
  await writeFile(path.join(root, corrupted.storedPath), new Uint8Array(PDF_BYTES.byteLength).fill(7))
  await unlink(path.join(root, absent.storedPath))
  return { root, from, good, corrupted, absent }
}

test('salin surat jalan: disalin, dilewati, tidak cocok, hilang, dan aman diulang', async () => {
  const { root, from, good, corrupted, absent } = await deliveredOnDisk()
  const fake = fakeS3()
  const to = s3EvidenceStore(S3_SETTINGS, { requestHandler: fake.handler })
  assert.deepEqual(await copyEvidenceFiles(from, to), { copied: 1, skipped: 0, mismatched: [corrupted.id], missing: [absent.id] })
  assert.deepEqual([...(fake.objects.get(`bucket/surat-jalan/${good.storedPath}`) ?? [])], [...PDF_BYTES])
  assert.deepEqual(await copyEvidenceFiles(from, to), { copied: 0, skipped: 1, mismatched: [corrupted.id], missing: [absent.id] })
  assert.equal(fake.objects.has(`bucket/surat-jalan/${corrupted.storedPath}`), false)
  assert.equal(fake.objects.has(`bucket/surat-jalan/${absent.storedPath}`), false)
  await rm(root, { recursive: true, force: true })
})

test('objek di bucket dengan ukuran berbeda disalin ulang dan diverifikasi', async () => {
  const { root, from, good } = await deliveredOnDisk()
  const fake = fakeS3()
  const to = s3EvidenceStore(S3_SETTINGS, { requestHandler: fake.handler })
  fake.objects.set(`bucket/surat-jalan/${good.storedPath}`, new Uint8Array([9]))
  assert.equal((await copyEvidenceFiles(from, to)).copied, 1)
  assert.deepEqual([...(fake.objects.get(`bucket/surat-jalan/${good.storedPath}`) ?? [])], [...PDF_BYTES])
  await rm(root, { recursive: true, force: true })
})
