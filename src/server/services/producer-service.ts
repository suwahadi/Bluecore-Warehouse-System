import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { MAX_SUGGESTED_MANUFACTURER, nextManufacturerNo } from '@/domain/producer/directory'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { rethrowDuplicate } from '../db-errors'
import { requireStepUp } from '../guards'
import { cartons, producers, productionJobs, purchaseOrders, sessions, users } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { lockActive, rebuildWorkTables } from './data-source-service'

export type ProducerView = {
  id: string
  code: string
  name: string
  manufacturerNo: number | null
  labelName: string | null
  status: 'active' | 'inactive'
  activeAdmins: number
  hasPurchaseOrders: boolean
  version: number
}

export type ProducerDetails = { manufacturerNo?: number | null; labelName?: string | null }

const columns = {
  id: producers.id,
  code: producers.code,
  name: producers.name,
  manufacturerNo: producers.manufacturerNo,
  labelName: producers.labelName,
  status: producers.status,
  version: producers.version,
}

const withActiveAdmins = async (executor: Executor, rows: Array<Omit<ProducerView, 'activeAdmins' | 'hasPurchaseOrders'>>): Promise<ProducerView[]> => {
  if (rows.length === 0) return []
  const ids = rows.map(row => row.id)
  const counts = await executor
    .select({ producerId: users.producerId, total: sql<number>`count(*)`.mapWith(Number) })
    .from(users)
    .where(and(eq(users.role, 'admin'), eq(users.status, 'active'), inArray(users.producerId, ids)))
    .groupBy(users.producerId)
  const withOrders = await executor.selectDistinct({ producerId: purchaseOrders.producerId }).from(purchaseOrders).where(inArray(purchaseOrders.producerId, ids))
  const byProducer = new Map(counts.map(count => [count.producerId, count.total]))
  const ordered = new Set(withOrders.map(row => row.producerId))
  return rows.map(row => ({ ...row, activeAdmins: byProducer.get(row.id) ?? 0, hasPurchaseOrders: ordered.has(row.id) }))
}

export const listProducers = async (): Promise<ProducerView[]> => withActiveAdmins(db(), await db().select(columns).from(producers).orderBy(asc(producers.name)))

const findProducer = async (id: string): Promise<ProducerView> => {
  const [row] = await withActiveAdmins(db(), await db().select(columns).from(producers).where(eq(producers.id, id)))
  if (!row) throw new AppError('NOT_FOUND')
  return row
}

const DUPLICATES: Record<string, [string, string]> = {
  producers_code_unique: ['code', 'Kode produsen sudah dipakai.'],
  producers_manufacturer_no_unique: ['manufacturerNo', 'Nomor manufacturer sudah dipakai produsen lain.'],
}

export const suggestedManufacturerNo = async (executor: Executor = db()): Promise<number | null> => {
  const [row] = await executor.select({ highest: sql<number | null>`max(${producers.manufacturerNo})` }).from(producers)
  return nextManufacturerNo([row?.highest === null || row?.highest === undefined ? null : Number(row.highest)])
}

const requireNameFree = async (executor: Executor, name: string, exceptId: string | null): Promise<void> => {
  const sameName = sql`lower(trim(${producers.name})) = lower(trim(${name}))`
  const [twin] = await executor
    .select({ id: producers.id })
    .from(producers)
    .where(exceptId ? and(sameName, ne(producers.id, exceptId)) : sameName)
    .limit(1)
  if (!twin) return
  const message = `${name.trim()} sudah ada.`
  throw new AppError('DUPLICATE', { message, fields: { name: message } })
}

const NO_MANUFACTURER_LEFT = `Isi nomor manufacturer. Nomor otomatis hanya sampai ${MAX_SUGGESTED_MANUFACTURER}.`

export const createProducer = async (
  ctx: AuthContext,
  input: { code: string; name: string; note: string } & ProducerDetails,
  meta: RequestMeta,
  now = new Date(),
): Promise<ProducerView> => {
  requireStepUp(ctx, now)
  const id = newId()
  await db()
    .transaction(async tx => {
      await requireNameFree(tx, input.name, null)
      const manufacturerNo = input.manufacturerNo === undefined ? await suggestedManufacturerNo(tx) : input.manufacturerNo
      if (input.manufacturerNo === undefined && manufacturerNo === null) throw new AppError('VALIDATION_FAILED', { message: NO_MANUFACTURER_LEFT, fields: { manufacturerNo: NO_MANUFACTURER_LEFT } })
      const record = { code: input.code, name: input.name, manufacturerNo, labelName: input.labelName ?? null }
      await tx.insert(producers).values({ id, ...record, status: 'active', createdAt: now, updatedAt: now })
      await recordAudit(
        tx,
        meta,
        { action: 'producer.created', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'producer', targetId: id, reason: input.note, after: record },
        now,
      )
    })
    .catch(error => rethrowDuplicate(error, DUPLICATES))
  return findProducer(id)
}

export const updateProducer = async (
  ctx: AuthContext,
  id: string,
  input: { version: number; code?: string; name?: string; status?: 'active' | 'inactive' } & ProducerDetails,
  meta: RequestMeta,
  now = new Date(),
): Promise<ProducerView> => {
  await db()
    .transaction(async tx => {
      if (input.manufacturerNo !== undefined) await lockActive(tx, 'po', now)
      const [target] = await tx.select().from(producers).where(eq(producers.id, id)).for('update')
      if (!target) throw new AppError('NOT_FOUND')
      if (target.version !== input.version) throw new AppError('VERSION_CONFLICT')
      const changes = {
        ...(input.code !== undefined && input.code !== target.code ? { code: input.code } : {}),
        ...(input.name !== undefined && input.name !== target.name ? { name: input.name } : {}),
        ...(input.status !== undefined && input.status !== target.status ? { status: input.status } : {}),
        ...(input.manufacturerNo !== undefined && input.manufacturerNo !== target.manufacturerNo ? { manufacturerNo: input.manufacturerNo } : {}),
        ...(input.labelName !== undefined && input.labelName !== target.labelName ? { labelName: input.labelName } : {}),
      }
      if (Object.keys(changes).length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Tidak ada data yang berubah.' })
      if (changes.name !== undefined) await requireNameFree(tx, changes.name, id)
      if (changes.manufacturerNo !== undefined) {
        const [printed] = await tx.select({ id: cartons.id }).from(cartons).innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId)).where(eq(productionJobs.producerId, id)).limit(1)
        if (printed) {
          const message = 'Nomor manufacturer sudah dipakai di label kardus, jadi tidak bisa diubah.'
          throw new AppError('VALIDATION_FAILED', { message, fields: { manufacturerNo: message } })
        }
      }
      if (changes.code !== undefined) {
        const [order] = await tx.select({ id: purchaseOrders.id }).from(purchaseOrders).where(eq(purchaseOrders.producerId, id)).limit(1)
        if (order) {
          const message = 'Kode dipakai di nomor PO dan kode kardus, jadi tidak bisa diubah.'
          throw new AppError('VALIDATION_FAILED', { message, fields: { code: message } })
        }
      }
      await tx.update(producers).set({ ...changes, version: target.version + 1, updatedAt: now }).where(eq(producers.id, id))
      if (changes.manufacturerNo !== undefined) await rebuildWorkTables(tx, now)
      const [revoked] =
        changes.status === 'inactive'
          ? await tx
              .update(sessions)
              .set({ revokedAt: now, revokedReason: 'producer_deactivated' })
              .where(and(isNull(sessions.revokedAt), inArray(sessions.userId, tx.select({ id: users.id }).from(users).where(eq(users.producerId, id)))))
          : [{ affectedRows: 0 }]
      const before = Object.fromEntries(Object.keys(changes).map(key => [key, target[key as keyof typeof changes]]))
      await recordAudit(tx, meta, {
        action: 'producer.updated',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'producer',
        targetId: id,
        before,
        after: { ...changes, sessionsRevoked: revoked.affectedRows },
      }, now)
    })
    .catch(error => rethrowDuplicate(error, DUPLICATES))
  return findProducer(id)
}
