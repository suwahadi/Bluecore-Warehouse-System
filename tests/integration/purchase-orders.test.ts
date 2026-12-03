import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GET as detailRoute } from '@/app/api/v1/purchase-orders/[id]/route'
import { GET as listRoute } from '@/app/api/v1/purchase-orders/route'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { db } from '@/server/db/client'
import { listPurchaseOrders, loadPoState, type PoListItem } from '@/server/services/po-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { replaceableKeys } from '../support/imports'
import { markPrepared, markPrinted, PROBIOMAX_SNAPSHOT } from '../support/production'
import { CANTIGA_ORDERS, eanFile, kartonFile, kodeFile, masterPoFile, PRICE, type SourceFile } from '../support/source-files'
import { signedIn, superadminWithStepUp } from './flows'
import { call, createProducer, errorCode, useTestDatabase } from './harness'

useTestDatabase()

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000002', ip: '10.0.0.6', userAgent: 'integration-test' }

const contextOf = async (cookie: string): Promise<AuthContext> => {
  const ctx = await loadSession(cookie)
  assert.ok(ctx)
  return ctx
}

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

const TBBS_ORDERS = [{ no: 1, number: 'PO.001', deadline: 46346, product: 'Max Oil', variant: '100 ml', qty: 90 }]

const seedSources = async (cantigaOptions: { manufacturerNo?: number }) => {
  const cantiga = await createProducer('CNTG', 'Cantiga', 'active', cantigaOptions)
  const tbbs = await createProducer('TBBS', 'PT. Tiga Berkah Bersaudara', 'active', { manufacturerNo: 4 })
  const superadmin = await superadminWithStepUp('Superadmin PO')
  const ctx = await contextOf(superadmin.cookie)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile()], ['karton', kartonFile()]] as const) await importAndApply(ctx, source, file)
  await importAndApply(ctx, 'po', masterPoFile(CANTIGA_ORDERS, 'MASTER PO.xlsm', { 'PO Tiga Berkah': TBBS_ORDERS }))
  return { cantiga, tbbs, superadmin, ctx }
}

const listAs = async (cantigaOptions: { manufacturerNo?: number }, now = new Date('2026-11-18T03:00:00.000Z')) => {
  const { ctx } = await seedSources(cantigaOptions)
  return listPurchaseOrders(ctx, now)
}

test('Superadmin melihat semua produsen, Admin hanya produsennya', async () => {
  const { cantiga, superadmin } = await seedSources({ manufacturerNo: 2 })
  const admin = await signedIn('admin', 'Admin Cantiga', cantiga)
  const all = (await (await call(listRoute, { cookie: superadmin.cookie })).json()) as { items: PoListItem[] }
  assert.deepEqual(new Set(all.items.map(po => po.producer.code)), new Set(['CNTG', 'TBBS']))
  const own = (await (await call(listRoute, { cookie: admin.cookie })).json()) as { items: PoListItem[] }
  assert.ok(own.items.length > 0 && own.items.every(po => po.producer.code === 'CNTG'))
  const other = all.items.find(po => po.producer.code === 'TBBS')
  assert.ok(other)
  assert.equal(await errorCode(await call(detailRoute, { cookie: admin.cookie, params: { id: other.id } })), 'NOT_FOUND')
  assert.equal((await call(detailRoute, { cookie: admin.cookie, params: { id: own.items[0]?.id ?? '' } })).status, 200)
})

test('PO lengkap berstatus Baru, lalu Terlambat setelah deadline lewat di Asia/Jakarta', async () => {
  const { ctx } = await seedSources({ manufacturerNo: 2 })
  const before = (await listPurchaseOrders(ctx, new Date('2026-11-20T16:59:00.000Z'))).find(po => po.number === 'PO.001/CNTG/FLEXO/2026')
  assert.deepEqual([before?.status, before?.late, before?.cartons], ['Baru', false, { full: 25, rest: 0, total: 25 }])
  const after = (await listPurchaseOrders(ctx, new Date('2026-11-21T17:01:00.000Z'))).find(po => po.number === 'PO.001/CNTG/FLEXO/2026')
  assert.deepEqual([after?.status, after?.late], ['Terlambat', true])
})

test('respons daftar PO tidak memuat angka harga', async () => {
  assert.doesNotMatch(JSON.stringify(await listAs({ manufacturerNo: 2 })), new RegExp(String(PRICE)))
})

test('pembacaan PO terbatas satu produsen atau satu PO sama dengan pembacaan penuh', async () => {
  const now = new Date('2026-11-27T03:00:00.000Z')
  const { cantiga, tbbs, ctx } = await seedSources({ manufacturerNo: 2 })
  const job = await markPrepared(tbbs, 'PO.001', { ...PROBIOMAX_SNAPSHOT, number: 'PO.001' }, ctx.userId)
  await markPrinted(job, 1, 'TBBS-26-0001-001', null, ctx.userId)
  const full = await loadPoState(db(), now)
  const ofProducer = (id: string) => full.filter(state => state.row.producerId === id)
  assert.deepEqual(await loadPoState(db(), now, { producerId: cantiga }), ofProducer(cantiga))
  assert.deepEqual(await loadPoState(db(), now, { producerId: tbbs, number: 'PO.001' }), ofProducer(tbbs))
})
