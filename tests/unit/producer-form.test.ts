import { test } from 'node:test'
import assert from 'node:assert/strict'
import { producerChanges, type ProducerForm } from '@/app/list-produsen/producer-form'
import type { ProducerView } from '@/server/services/producer-service'

const producer: ProducerView = {
  id: 'p1',
  code: 'CNTG',
  name: 'Cantiga',
  manufacturerNo: 2,
  labelName: 'CV. CANTIGA',
  status: 'active',
  activeAdmins: 1,
  hasPurchaseOrders: false,
  version: 3,
}

const formOf = (overrides: Partial<ProducerForm> = {}): ProducerForm => ({ code: 'CNTG', name: 'Cantiga', manufacturerNo: '2', labelName: 'CV. CANTIGA', status: 'active', ...overrides })

test('form yang sama dengan data produsen tidak mengirim perubahan', () => {
  assert.deepEqual(producerChanges(producer, formOf()), {})
})

test('kode ditulis huruf kecil dan spasi tetap dianggap sama', () => {
  assert.deepEqual(producerChanges(producer, formOf({ code: ' cntg ', name: 'Cantiga ' })), {})
})

test('isian dikosongkan dikirim null', () => {
  assert.deepEqual(producerChanges(producer, formOf({ manufacturerNo: '', labelName: ' ' })), { manufacturerNo: null, labelName: null })
})

test('hanya isian yang berubah yang dikirim', () => {
  assert.deepEqual(producerChanges(producer, formOf({ name: 'CV. Cantiga', status: 'inactive' })), { name: 'CV. Cantiga', status: 'inactive' })
})
