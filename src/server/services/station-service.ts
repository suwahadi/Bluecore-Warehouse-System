import { and, asc, eq } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { nextStationCode } from '@/domain/station'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { rethrowDuplicate } from '../db-errors'
import { stations } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'

export type StationView = { id: string; code: string; name: string; status: 'active' | 'inactive'; version: number }

const columns = { id: stations.id, code: stations.code, name: stations.name, status: stations.status, version: stations.version }

const ownProducer = (ctx: AuthContext): string => {
  if (!ctx.producer) throw new AppError('FORBIDDEN')
  return ctx.producer.id
}

export const listStations = async (ctx: AuthContext): Promise<StationView[]> =>
  db().select(columns).from(stations).where(eq(stations.producerId, ownProducer(ctx))).orderBy(asc(stations.code))

const findStation = async (ctx: AuthContext, id: string): Promise<StationView> => {
  const [row] = await db()
    .select(columns)
    .from(stations)
    .where(and(eq(stations.id, id), eq(stations.producerId, ownProducer(ctx))))
  if (!row) throw new AppError('NOT_FOUND')
  return row
}

const CODE_DUPLICATE = { stations_producer_code_unique: ['code', 'Kode stasiun baru saja dipakai. Coba simpan lagi.'] as [string, string] }

export const createStation = async (ctx: AuthContext, input: { name?: string }, meta: RequestMeta, now = new Date()): Promise<StationView> => {
  const producerId = ownProducer(ctx)
  const id = newId()
  await db()
    .transaction(async tx => {
      const existing = await tx.select({ code: stations.code }).from(stations).where(eq(stations.producerId, producerId)).for('update')
      const code = nextStationCode(existing.map(row => row.code))
      const name = input.name ?? `Stasiun ${code.slice(3)}`
      await tx.insert(stations).values({ id, producerId, code, name, status: 'active', createdAt: now, updatedAt: now })
      await recordAudit(tx, meta, { action: 'station.created', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'station', targetId: id, after: { producerId, code, name } }, now)
    })
    .catch(error => rethrowDuplicate(error, CODE_DUPLICATE))
  return findStation(ctx, id)
}

export const updateStation = async (
  ctx: AuthContext,
  id: string,
  input: { version: number; name?: string; status?: 'active' | 'inactive' },
  meta: RequestMeta,
  now = new Date(),
): Promise<StationView> => {
  const producerId = ownProducer(ctx)
  await db().transaction(async tx => {
    const [target] = await tx
      .select()
      .from(stations)
      .where(and(eq(stations.id, id), eq(stations.producerId, producerId)))
      .for('update')
    if (!target) throw new AppError('NOT_FOUND')
    if (target.version !== input.version) throw new AppError('VERSION_CONFLICT')
    const changes = {
      ...(input.name !== undefined && input.name !== target.name ? { name: input.name } : {}),
      ...(input.status !== undefined && input.status !== target.status ? { status: input.status } : {}),
    }
    if (Object.keys(changes).length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Tidak ada data yang berubah.' })
    await tx.update(stations).set({ ...changes, version: target.version + 1, updatedAt: now }).where(eq(stations.id, id))
    const before = Object.fromEntries(Object.keys(changes).map(key => [key, target[key as keyof typeof changes]]))
    await recordAudit(tx, meta, { action: 'station.updated', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'station', targetId: id, before, after: changes }, now)
  })
  return findStation(ctx, id)
}
