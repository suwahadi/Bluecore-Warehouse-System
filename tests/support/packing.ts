import assert from 'node:assert/strict'
import type { LotInput } from '@/domain/po/lots'
import { legacyRecordingPath, recordingPath, type RecordingCarton, type RecordingContainer, type RecordingData } from '@/domain/packing/recording'
import type { SourceKind } from '@/domain/sources/versions'
import type { RequestMeta } from '@/server/audit'
import { db } from '@/server/db/client'
import { stations } from '@/server/db/schema'
import { newId } from '@/server/security'
import { applyImport, startImport } from '@/server/services/data-source-service'
import { closeCarton, openCarton } from '@/server/services/packing-service'
import { listPurchaseOrders } from '@/server/services/po-service'
import { printBatchLabels, printLabels, saveLots, type StickerData } from '@/server/services/production-service'
import { loadSession, type AuthContext } from '@/server/sessions'
import { login, signedIn, superadminWithStepUp } from '../integration/flows'
import { createAccount, createProducer } from '../integration/harness'
import { replaceableKeys } from './imports'
import { eanFile, kartonFile, kodeFile, masterPoFile, type SourceFile } from './source-files'
import type { FixtureCell } from './xlsx'

export const PACKING_NOW = new Date('2026-11-18T03:00:00.000Z')

const meta: RequestMeta = { requestId: '00000000-0000-4000-8000-000000000006', ip: '10.0.0.10', userAgent: 'integration-test' }

const ONE_BATCH: LotInput[] = [{ producedOn: '2026-11-17', seq: 1, from: 1 }]

export const contextOf = async (cookie: string): Promise<AuthContext> => {
  const ctx = await loadSession(cookie)
  assert.ok(ctx)
  return ctx
}

const importAndApply = async (ctx: AuthContext, source: SourceKind, file: SourceFile) => {
  const review = await startImport(ctx, source, file)
  assert.deepEqual(review.problems, [])
  await applyImport(ctx, source, review.id, { note: null, replace: replaceableKeys(review) }, meta)
}

export const staffAt = async (producerId: string, name: string, code: string) => {
  const stationId = newId()
  const now = new Date()
  await db().insert(stations).values({ id: stationId, producerId, code, name: `Meja ${code}`, createdAt: now, updatedAt: now })
  const account = await createAccount('staff', name, { producerId, stationId })
  const cookie = await login(account.username)
  return { ctx: await contextOf(cookie), cookie }
}

export const secondStaff = async (cantigaId: string, name: string, code: string): Promise<AuthContext> => (await staffAt(cantigaId, name, code)).ctx

export const packingSetup = async (options: { printTo?: number; eanExtra?: FixtureCell[][] } = {}) => {
  const cantigaId = await createProducer('CNTG', 'Cantiga', 'active', { manufacturerNo: 2 })
  const superadminCtx = await contextOf((await superadminWithStepUp('Superadmin Packing')).cookie)
  for (const [source, file] of [['kode', kodeFile()], ['ean', eanFile(options.eanExtra)], ['karton', kartonFile()], ['po', masterPoFile()]] as const) await importAndApply(superadminCtx, source, file)
  const adminAccount = await signedIn('admin', 'Admin Cantiga', cantigaId)
  const admin = await contextOf(adminAccount.cookie)
  const po = (await listPurchaseOrders(admin, PACKING_NOW)).find(item => item.number === 'PO.001/CNTG/FLEXO/2026')
  assert.ok(po)
  await saveLots(admin, po.id, ONE_BATCH, meta, PACKING_NOW)
  await printBatchLabels(admin, po.id, { size: 'besar' }, meta, PACKING_NOW)
  const { stickers: printed } = await printLabels(admin, po.id, { from: 1, to: options.printTo ?? 3 }, meta, PACKING_NOW)
  const staff = await staffAt(cantigaId, 'Staf Satu', 'ST-01')
  return { cantigaId, superadminCtx, admin, adminCookie: adminAccount.cookie, staff: staff.ctx, staffCookie: staff.cookie, po, printed }
}

export type RecordingOptions = { container?: RecordingContainer; copy?: number; legacy?: boolean }

export const recordingFor = (carton: RecordingCarton, at: Date, options: RecordingOptions = {}): RecordingData => {
  const id = newId()
  const container = options.container ?? 'webm'
  const path = options.legacy ? legacyRecordingPath(carton.code, id, at, container) : recordingPath(carton, at, container, options.copy)
  return { id, path, ...(options.container ? { container: options.container } : {}), bytes: 2048, durationMs: 90_000, sha256: 'b'.repeat(64), startedAt: at.toISOString(), endedAt: new Date(at.getTime() + 90_000).toISOString(), audio: false, device: { id: 'pc-uji', name: 'PC Uji' } }
}

export const packOne = async (staff: AuthContext, printed: StickerData, at = PACKING_NOW, counts: { wrongScans?: number; typedInputs?: number } = {}, recording: RecordingOptions = {}) => {
  const opened = await openCarton(staff, { text: printed.barcode ?? '' }, meta, at)
  await closeCarton(staff, opened.carton.id, opened.openId, { scanned: printed.qty, weightGrams: 12550, recording: recordingFor(opened.carton, at, recording), labelText: printed.barcode ?? '', weightConfirmation: null, ...counts }, meta, at)
  return opened.carton
}
