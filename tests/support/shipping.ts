import assert from 'node:assert/strict'
import { eq } from 'drizzle-orm'
import type { LotInput } from '@/domain/po/lots'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { appSettings, producers, users } from '@/server/db/schema'
import { listPurchaseOrders } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots } from '@/server/services/production-service'
import { packingSetup, packOne, PACKING_NOW } from './packing'
import { MAXICURE_EAN_ROW } from './source-files'

export const TEST_SENDER = { name: 'CV. Uji Kirim', address: 'Jl. Contoh No. 1, Bogor', phone: '0800-0000-0001' }

export const TEST_RECIPIENT = { name: 'Gudang Uji', contact: 'Petugas Uji', address: 'Jl. Contoh No. 2, Tangerang', phone: '0800-0000-0002' }

export const setContacts = async (producerId: string): Promise<void> => {
  const now = new Date()
  await db().update(producers).set({ sjName: TEST_SENDER.name, sjAddress: TEST_SENDER.address, sjPhone: TEST_SENDER.phone }).where(eq(producers.id, producerId))
  const [anyone] = await db().select({ id: users.id }).from(users).limit(1)
  if (!anyone) throw new Error('Buat akun dulu sebelum mengisi data penerima.')
  await db()
    .insert(appSettings)
    .values({ key: 'shipping.recipient', value: TEST_RECIPIENT, version: 1, updatedAt: now, updatedBy: anyone.id })
    .onDuplicateKeyUpdate({ set: { value: TEST_RECIPIENT, updatedAt: now } })
}

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000021', ip: '10.0.0.21', userAgent: 'integration-test' }

const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]

export const shippingSetup = async () => {
  const setup = await packingSetup({ eanExtra: [MAXICURE_EAN_ROW] })
  const po2 = (await listPurchaseOrders(setup.admin, PACKING_NOW)).find(item => item.number === 'PO.002/CNTG/FLEXO/2026')
  assert.ok(po2)
  await saveLots(setup.admin, po2.id, ONE_BATCH, meta, PACKING_NOW)
  await printBatchLabels(setup.admin, po2.id, { size: 'besar' }, meta, PACKING_NOW)
  const { stickers: printed2 } = await printLabels(setup.admin, po2.id, { from: 1, to: 5 }, meta, PACKING_NOW)
  const packed1 = [await packOne(setup.staff, setup.printed[0]!), await packOne(setup.staff, setup.printed[1]!)]
  const packed2 = []
  for (const sticker of printed2) packed2.push(await packOne(setup.staff, sticker))
  await setContacts(setup.cantigaId)
  return { ...setup, po2, printed2, packed1, packed2 }
}

export const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n%uji surat jalan\n')

export const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])

export const JPG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46])

export const EXE_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0])

export const readingOf = (number: string) => ({ method: 'pdf' as const, pages: 1, number })

export const deliverForm = (input: { number: string; version: number; cartonIds: string[]; note?: string; files: Array<{ name: string; bytes: Uint8Array }>; reading?: string }): FormData => {
  const form = new FormData()
  form.append('reading', input.reading ?? JSON.stringify(readingOf(input.number)))
  form.append('version', String(input.version))
  form.append('cartonIds', JSON.stringify(input.cartonIds))
  if (input.note !== undefined) form.append('note', input.note)
  for (const file of input.files) form.append('files', new File([new Uint8Array(file.bytes)], file.name))
  return form
}
