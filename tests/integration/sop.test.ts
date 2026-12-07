import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { sopBundle } from '@/server/services/sop-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { eanFile, kartonFile, kodeFile, type SourceFile } from '../support/source-files'
import { replaceableKeys } from '../support/imports'
import { superadminWithStepUp } from './flows'
import { useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000001', ip: '10.0.0.5', userAgent: 'integration-test' }

const superadmin = async (): Promise<AuthContext> => {
  const account = await superadminWithStepUp('Superadmin SOP')
  const ctx = await loadSession(account.cookie)
  assert.ok(ctx)
  return ctx
}

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  return applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

test('tabel susunan SOP dibaca dari 03B aktif hanya bila SOP Packing Kardus diminta', async () => {
  assert.deepEqual(await sopBundle('admin', ['sop-karton', 'sop-bn']), { sopIds: ['sop-karton', 'sop-bn'], cartons: [], showDiffers: false })
  const ctx = await superadmin()
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()]] as const) await importAndApply(ctx, source, file)
  const bundle = await sopBundle('superadmin', ['sop-karton'])
  assert.deepEqual(bundle.cartons, [
    { package: 'Botol Agro', size: '500 ml', box: 'Kardus L', perBox: 15, layout: '', layer: '', partition: '' },
    { package: 'Botol Agro', size: '100 ml', box: 'Kardus XL', perBox: 90, layout: '', layer: '', partition: '' },
  ])
  assert.equal(bundle.showDiffers, true)
  assert.deepEqual(await sopBundle('staff', ['sop-label']), { sopIds: ['sop-label'], cartons: [], showDiffers: false })
})
