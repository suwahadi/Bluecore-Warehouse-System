import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RequestMeta } from '@/server/audit'
import { printLabels } from '@/server/services/production-service'
import { systemNotes } from '@/server/services/system-notes-service'
import { clonePo } from '../support/issues'
import { packingSetup, PACKING_NOW as NOW } from '../support/packing'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000052', ip: '10.0.0.52', userAgent: 'integration-test' }

const daysAfter = (days: number): Date => new Date(NOW.getTime() + days * 24 * 60 * 60 * 1000)

const BATCH_NOTE = 'Barcode kardus memakai urutan batch 02 karena 01 pernah dipakai. BN yang tercetak tidak berubah.'

test('Catatan sistem memuat barcode yang digeser dalam 30 hari terakhir, terbaru di atas', async () => {
  const { admin, superadminCtx, po } = await packingSetup()
  assert.deepEqual(await systemNotes(superadminCtx, NOW), [])
  const first = await clonePo(po.id, 'PO.001/CNTG/AGRO/2026')
  await printLabels(admin, first.id, { from: 1, to: 1 }, meta, NOW)
  assert.deepEqual(await systemNotes(superadminCtx, NOW), [{ at: NOW.toISOString(), number: 'PO.001/CNTG/AGRO/2026', producer: 'Cantiga', text: BATCH_NOTE }])
  const later = await clonePo(po.id, 'PO.001/CNTG/PRINT/2026')
  await printLabels(admin, later.id, { from: 1, to: 1 }, meta, daysAfter(1))
  assert.deepEqual((await systemNotes(superadminCtx, daysAfter(2))).map(note => note.number), ['PO.001/CNTG/PRINT/2026', 'PO.001/CNTG/AGRO/2026'])
  assert.deepEqual((await systemNotes(superadminCtx, daysAfter(30.5))).map(note => note.number), ['PO.001/CNTG/PRINT/2026'])
  assert.deepEqual(await systemNotes(superadminCtx, daysAfter(32)), [])
})

test('Catatan sistem hanya untuk Superadmin', async () => {
  const { admin, staff } = await packingSetup()
  await assert.rejects(systemNotes(admin, NOW), { code: 'FORBIDDEN' })
  await assert.rejects(systemNotes(staff, NOW), { code: 'FORBIDDEN' })
})
