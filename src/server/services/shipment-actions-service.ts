import { and, asc, eq, inArray } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import type { ReprintView } from '@/domain/po/reprint'
import type { ShipmentSheet } from '@/domain/shipping/sheet'
import type { ShipmentRow } from '@/domain/shipping/shipment'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { cartons, productionJobs, reprintRequests, shipmentCartons, shipments } from '../db/schema'
import { requireFreshPassword } from '../guards'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { reprintViewOf } from './reprint-service'
import { lockShipmentScope } from './shipment-locks'
import { SHIPMENT_MISSING, shipmentRowOf, visibleShipment } from './shipment-service'

const NOT_RELATED = 'Pembatalan hanya dapat dilakukan Admin produsen terkait.'

const OPEN_REQUEST = ['menunggu', 'disetujui'] as const

const invalid = (message: string): AppError => new AppError('VALIDATION_FAILED', { message })

const shipmentJobs = async (executor: Executor, shipmentId: string) =>
  executor
    .selectDistinct({ id: productionJobs.id, number: productionJobs.number })
    .from(shipmentCartons)
    .innerJoin(productionJobs, eq(productionJobs.id, shipmentCartons.jobId))
    .where(eq(shipmentCartons.shipmentId, shipmentId))

const openRequests = (shipmentId: string) => and(eq(reprintRequests.shipmentId, shipmentId), eq(reprintRequests.kind, 'sj'), inArray(reprintRequests.status, [...OPEN_REQUEST]))

export const cancelShipment = async (
  ctx: AuthContext,
  id: string,
  input: { version: number; reason: string },
  meta: RequestMeta,
  now = new Date(),
): Promise<{ outcome: 'cancelled' | 'unvalidated'; shipment: ShipmentRow }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: NOT_RELATED })
  const producerId = ctx.producer.id
  requireFreshPassword(ctx, now)
  const reason = input.reason.trim()
  if (reason.length < 3) throw invalid('Isi alasan pembatalan.')
  const [target] = await db().select({ producerId: shipments.producerId, status: shipments.status }).from(shipments).where(eq(shipments.id, id))
  if (!target) throw new AppError('NOT_FOUND', { message: SHIPMENT_MISSING })
  if (target.producerId !== producerId) throw new AppError('FORBIDDEN', { message: NOT_RELATED })
  if (target.status === 'batal') throw invalid(SHIPMENT_MISSING)
  const jobs = await shipmentJobs(db(), id)
  return db().transaction(async tx => {
    const scope = await lockShipmentScope(tx, producerId, { jobIds: jobs.map(job => job.id) })
    const [locked] = await tx.select().from(shipments).where(eq(shipments.id, id)).for('update')
    if (!locked || locked.status === 'batal') throw invalid(SHIPMENT_MISSING)
    if (locked.version !== input.version) throw new AppError('VERSION_CONFLICT')
    const links = await tx.select().from(shipmentCartons).where(eq(shipmentCartons.shipmentId, id))
    const actor = { actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'shipment', targetId: id, reason } as const
    if (locked.status === 'siap_jalan') {
      const printed = links.filter(link => link.state === 'dicetak').map(link => link.cartonId)
      if (printed.length > 0)
        await tx
          .update(cartons)
          .set({ shipmentId: null })
          .where(and(inArray(cartons.id, printed), eq(cartons.shipmentId, id)))
      await tx.update(shipments).set({ status: 'batal', cancelledAt: now, cancelledBy: ctx.userId, cancelReason: reason, version: locked.version + 1 }).where(eq(shipments.id, id))
      const requests = await tx.select().from(reprintRequests).where(openRequests(id)).orderBy(asc(reprintRequests.id)).for('update')
      for (const request of requests) await tx.update(reprintRequests).set({ status: 'batal', version: request.version + 1 }).where(eq(reprintRequests.id, request.id))
      await recordAudit(tx, meta, { action: 'shipment.cancelled', outcome: 'success', ...actor, after: { number: locked.number, requestsClosed: requests.length } }, now)
      return { outcome: 'cancelled' as const, shipment: await shipmentRowOf(tx, id) }
    }
    const closedJobs = new Set(scope.jobs.filter(job => !job.active).map(job => job.id))
    const received = links.filter(link => link.state === 'diterima').map(link => link.cartonId)
    const withdrawn = links.filter(link => link.state === 'diterima' && closedJobs.has(link.jobId)).map(link => link.cartonId)
    if (received.length > 0) {
      await tx.update(cartons).set({ status: 'selesai' }).where(inArray(cartons.id, received))
      if (withdrawn.length > 0) await tx.update(cartons).set({ status: 'ditarik' }).where(inArray(cartons.id, withdrawn))
      await tx
        .update(shipmentCartons)
        .set({ state: 'dicetak' })
        .where(and(eq(shipmentCartons.shipmentId, id), inArray(shipmentCartons.cartonId, received)))
    }
    await tx.update(shipments).set({ status: 'siap_jalan', deliveredAt: null, deliveredBy: null, deliveredNote: null, version: locked.version + 1 }).where(eq(shipments.id, id))
    await recordAudit(tx, meta, { action: 'shipment.unvalidated', outcome: 'success', ...actor, after: { number: locked.number, cartons: received.length, withdrawn: withdrawn.length } }, now)
    return { outcome: 'unvalidated' as const, shipment: await shipmentRowOf(tx, id) }
  })
}

export const requestShipmentReprint = async (ctx: AuthContext, id: string, input: { reason: string }, meta: RequestMeta, now = new Date()): Promise<ReprintView> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Cetak ulang diajukan Admin produsen.' })
  const producerId = ctx.producer.id
  const reason = input.reason.trim()
  if (reason.length < 3) throw invalid('Isi alasan cetak ulang.')
  const target = await visibleShipment(db(), ctx, id)
  if (target.status === 'batal') throw invalid(SHIPMENT_MISSING)
  const [firstJob] = (await shipmentJobs(db(), id)).sort((a, b) => a.number.localeCompare(b.number, 'id', { numeric: true }))
  if (!firstJob) throw invalid(SHIPMENT_MISSING)
  const requestId = newId()
  await db().transaction(async tx => {
    const [locked] = await tx.select().from(shipments).where(eq(shipments.id, id)).for('update')
    if (!locked || locked.status === 'batal') throw invalid(SHIPMENT_MISSING)
    const [open] = await tx.select({ id: reprintRequests.id }).from(reprintRequests).where(openRequests(id)).limit(1).for('update')
    if (open) throw invalid('Permintaan cetak ulang ini sudah ada dan belum dipakai.')
    const label = `Surat jalan ${locked.number}`
    await tx.insert(reprintRequests).values({ id: requestId, producerId, jobId: firstJob.id, kind: 'sj', cartonIndex: null, label, reason, requestedBy: ctx.userId, requestedAt: now, shipmentId: id })
    await recordAudit(
      tx,
      meta,
      { action: 'shipment.reprint_requested', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'shipment', targetId: id, reason, after: { id: requestId, label } },
      now,
    )
  })
  return reprintViewOf(requestId)
}

export const reprintShipment = async (ctx: AuthContext, id: string, input: { requestId: string }, meta: RequestMeta, now = new Date()): Promise<{ sheet: ShipmentSheet }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Cetak ulang dilakukan Admin produsen.' })
  await visibleShipment(db(), ctx, id)
  const sheet = await db().transaction(async tx => {
    const [locked] = await tx.select().from(shipments).where(eq(shipments.id, id)).for('update')
    if (!locked || locked.status === 'batal') throw invalid(SHIPMENT_MISSING)
    const [request] = await tx.select().from(reprintRequests).where(eq(reprintRequests.id, input.requestId)).for('update')
    if (!request || request.kind !== 'sj' || request.shipmentId !== id || request.status !== 'disetujui') throw invalid('Cetak ulang belum disetujui Superadmin.')
    await tx.update(reprintRequests).set({ status: 'dipakai', usedAt: now, version: request.version + 1 }).where(eq(reprintRequests.id, request.id))
    await recordAudit(
      tx,
      meta,
      { action: 'shipment.reprinted', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'shipment', targetId: id, after: { number: locked.number, requestId: request.id } },
      now,
    )
    return locked.sheet
  })
  return { sheet }
}
