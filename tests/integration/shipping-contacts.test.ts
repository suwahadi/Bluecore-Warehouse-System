import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET as senderGetRoute, PUT as senderPutRoute } from '@/app/api/v1/producers/[id]/shipping-contact/route'
import { GET as recipientGetRoute, PUT as recipientPutRoute } from '@/app/api/v1/shipping/recipient/route'
import { TEST_RECIPIENT, TEST_SENDER } from '../support/shipping'
import { confirmStepUp, signedIn, superadminWithStepUp } from './flows'
import { auditCount, call, createProducer, errorCode, errorMessage, useTestDatabase } from './harness'

useTestDatabase()

const adminOf = async (code: string, name: string) => {
  const producerId = await createProducer(code, name)
  const admin = await signedIn('admin', `Admin ${name}`, producerId)
  return { producerId, admin }
}

test('Admin mengubah data pengirim produsennya sendiri dengan catatan dan password', async () => {
  const { producerId, admin } = await adminOf('CNTG', 'Cantiga')
  assert.equal((await confirmStepUp(admin.cookie)).status, 200)
  const response = await call(senderPutRoute, { method: 'PUT', cookie: admin.cookie, params: { id: producerId }, body: { version: 1, ...TEST_SENDER, note: 'Isi awal' } })
  assert.equal(response.status, 200, await response.clone().text())
  const { sender } = (await response.json()) as { sender: { contact: typeof TEST_SENDER; version: number } }
  assert.deepEqual(sender.contact, TEST_SENDER)
  assert.equal(sender.version, 2)
  assert.equal(await auditCount('shipping.sender_updated'), 1)
  const read = await call(senderGetRoute, { cookie: admin.cookie, params: { id: producerId } })
  assert.equal(read.status, 200)
})

test('Admin tidak bisa mengubah data pengirim produsen lain', async () => {
  const { admin } = await adminOf('CNTG', 'Cantiga')
  const otherId = await createProducer('LAIN', 'Produsen Lain')
  assert.equal((await confirmStepUp(admin.cookie)).status, 200)
  const response = await call(senderPutRoute, { method: 'PUT', cookie: admin.cookie, params: { id: otherId }, body: { version: 1, ...TEST_SENDER, note: 'Isi awal' } })
  assert.equal(response.status, 403)
  assert.equal(await errorMessage(response), 'Admin hanya bisa mengubah data produsennya sendiri.')
})

test('tanpa konfirmasi password perubahan pengirim ditolak', async () => {
  const { producerId, admin } = await adminOf('CNTG', 'Cantiga')
  const response = await call(senderPutRoute, { method: 'PUT', cookie: admin.cookie, params: { id: producerId }, body: { version: 1, ...TEST_SENDER, note: 'Isi awal' } })
  assert.equal(await errorCode(response), 'STEP_UP_REQUIRED')
})

test('catatan pendek dan alamat panjang ditolak dengan pesan prototipe', async () => {
  const { producerId, admin } = await adminOf('CNTG', 'Cantiga')
  assert.equal((await confirmStepUp(admin.cookie)).status, 200)
  const response = await call(senderPutRoute, { method: 'PUT', cookie: admin.cookie, params: { id: producerId }, body: { version: 1, ...TEST_SENDER, address: 'x'.repeat(201), note: 'ab' } })
  assert.equal(response.status, 400)
  const fields = Object.values(((await response.json()) as { error: { fields: Record<string, string> } }).error.fields)
  assert.ok(fields.includes('Isi catatan perubahan.'), fields.join(' | '))
  assert.ok(fields.includes('Alamat paling banyak 200 karakter.'), fields.join(' | '))
})

test('Superadmin mengatur penerima pertama kali dengan versi 0, lalu versi lama ditolak', async () => {
  const superadmin = await superadminWithStepUp('Superadmin Kirim')
  const first = await call(recipientPutRoute, { method: 'PUT', cookie: superadmin.cookie, body: { version: 0, ...TEST_RECIPIENT, note: 'Isi awal' } })
  assert.equal(first.status, 200, await first.clone().text())
  assert.equal(((await first.json()) as { version: number }).version, 1)
  const stale = await call(recipientPutRoute, { method: 'PUT', cookie: superadmin.cookie, body: { version: 0, ...TEST_RECIPIENT, note: 'Isi ulang' } })
  assert.equal(await errorCode(stale), 'VERSION_CONFLICT')
  assert.equal(await auditCount('shipping.recipient_updated'), 1)
  const { admin } = await adminOf('CNTG', 'Cantiga')
  assert.equal((await confirmStepUp(admin.cookie)).status, 200)
  const denied = await call(recipientPutRoute, { method: 'PUT', cookie: admin.cookie, body: { version: 1, ...TEST_RECIPIENT, note: 'Coba ubah' } })
  assert.equal(denied.status, 403)
  const read = await call(recipientGetRoute, { cookie: admin.cookie })
  assert.equal(read.status, 200)
  assert.equal(((await read.json()) as { recipient: { name: string } | null }).recipient?.name, 'Gudang Uji')
})

test('Superadmin mengubah data pengirim produsen mana pun dengan step-up', async () => {
  const producerId = await createProducer('CNTG', 'Cantiga')
  const superadmin = await superadminWithStepUp('Superadmin Kirim')
  const response = await call(senderPutRoute, { method: 'PUT', cookie: superadmin.cookie, params: { id: producerId }, body: { version: 1, ...TEST_SENDER, note: 'Isi awal' } })
  assert.equal(response.status, 200, await response.clone().text())
})
