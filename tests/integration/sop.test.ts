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
import { createProducer, useTestDatabase } from './harness'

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

const viewer = (role: AuthContext['role'], producer: AuthContext['producer'] = null) => ({ role, producer })

test('tabel susunan SOP dibaca dari 03B aktif hanya bila SOP Packing Kardus diminta', async () => {
  assert.deepEqual(await sopBundle(viewer('admin'), ['sop-karton', 'sop-bn']), { sopIds: ['sop-karton', 'sop-bn'], cartons: [], showDiffers: false })
  const ctx = await superadmin()
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()]] as const) await importAndApply(ctx, source, file)
  const bundle = await sopBundle(viewer('admin'), ['sop-karton'])
  assert.deepEqual(bundle.cartons, [
    { package: 'Botol Agro', size: '500 ml', box: 'Kardus L', perBox: 15, layout: '', layer: '', partition: '' },
    { package: 'Botol Agro', size: '100 ml', box: 'Kardus XL', perBox: 90, layout: '', layer: '', partition: '' },
  ])
  assert.equal(bundle.showDiffers, false)
  const logisto = { id: await createProducer('LGST', 'Logisto', 'active', { manufacturerNo: 8 }), code: 'LGST', name: 'Logisto' }
  const boxesFor = async (who: ReturnType<typeof viewer>) => (await sopBundle(who, ['sop-karton'])).cartons.map(row => `${row.package} ${row.size} ${row.perBox}`)
  const both = ['Botol Agro 500 ml 15', 'Botol Agro 100 ml 90', 'Botol Fliptop 25 ml 117', 'Botol Tetes 15 ml 135', 'Botol Tetes 30 ml 70']
  assert.deepEqual(await boxesFor(viewer('admin', logisto)), both)
  assert.deepEqual(await boxesFor(viewer('superadmin')), both)
  assert.equal((await sopBundle(viewer('superadmin'), ['sop-karton'])).showDiffers, true)
  assert.deepEqual(await sopBundle(viewer('staff'), ['sop-label']), { sopIds: ['sop-label'], cartons: [], showDiffers: false })
})
