import { and, desc, eq, inArray, isNull, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/mysql-core'
import { AppError } from '@/domain/errors'
import { sortReprints, type ReprintKind, type ReprintStatus, type ReprintView } from '@/domain/po/reprint'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import { producers, productionJobs, purchaseOrders, reprintRequests, users } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { purchaseOrderDetail, type PoDetail } from './po-service'
import { lockedState } from './production-service'

const LIST_LIMIT = 200

const invalid = (message: string) => new AppError('VALIDATION_FAILED', { message })

export const requestReprint = async (ctx: AuthContext, poId: string, input: { kind: ReprintKind; index?: number; reason: string; issue?: number }, meta: RequestMeta, now = new Date()): Promise<PoDetail> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Cetak ulang diajukan Admin produsen.' })
  const reason = input.reason.trim()
  if (reason.length < 3) throw invalid('Isi alasan cetak ulang.')
  await db().transaction(async tx => {
    const { state, job } = await lockedState(tx, ctx, poId, now, input.issue)
    if (!job || !state.job) throw invalid('Isi tanggal produksi dulu. Label belum bisa dicetak.')
    let label = `Label batch ${state.row.number}`
    let cartonIndex: number | null = null
    if (input.kind === 'label') {
      const carton = state.job.cartons.find(item => item.index === input.index)
      if (!carton || carton.prints.length === 0) throw invalid('Pilih kardus yang dicetak.')
      if (carton.status === 'selesai' || carton.status === 'terkirim') throw invalid(`Kardus ${carton.index} sudah dipacking. Cetak ulang tidak bisa diajukan.`)
      label = `Label ${state.row.number} · Kardus ${carton.index}/${state.totals.total}`
      cartonIndex = carton.index
    } else if (state.job.batchLabels.length === 0) throw invalid('Label batch PO ini belum dicetak.')
    const [open] = await tx
      .select({ id: reprintRequests.id })
      .from(reprintRequests)
      .where(
        and(
          eq(reprintRequests.jobId, job.id),
          eq(reprintRequests.kind, input.kind),
          cartonIndex === null ? isNull(reprintRequests.cartonIndex) : eq(reprintRequests.cartonIndex, cartonIndex),
          inArray(reprintRequests.status, ['menunggu', 'disetujui']),
        ),
      )
      .limit(1)
    if (open) throw invalid('Permintaan cetak ulang ini sudah ada dan belum dipakai.')
    const id = newId()
    await tx.insert(reprintRequests).values({ id, producerId: state.row.producerId, jobId: job.id, kind: input.kind, cartonIndex, label, reason, requestedBy: ctx.userId, requestedAt: now })
    await recordAudit(
      tx,
      meta,
      { action: 'reprint.requested', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', targetId: state.row.number.slice(0, 64), reason, after: { id, label } },
      now,
    )
  })
  return purchaseOrderDetail(ctx, poId, now)
}

const requester = alias(users, 'requester')
const decider = alias(users, 'decider')

const reprintViews = async (where: SQL | undefined): Promise<ReprintView[]> => {
  const rows = await db()
    .select({
      request: reprintRequests,
      number: productionJobs.number,
      producer: producers.name,
      poId: purchaseOrders.id,
      by: requester.name,
      decidedBy: decider.name,
    })
    .from(reprintRequests)
    .innerJoin(productionJobs, eq(productionJobs.id, reprintRequests.jobId))
    .innerJoin(producers, eq(producers.id, reprintRequests.producerId))
    .innerJoin(requester, eq(requester.id, reprintRequests.requestedBy))
    .leftJoin(decider, eq(decider.id, reprintRequests.decidedBy))
    .leftJoin(purchaseOrders, and(eq(purchaseOrders.producerId, productionJobs.producerId), eq(purchaseOrders.number, productionJobs.number), eq(productionJobs.active, true)))
    .where(where)
    .orderBy(desc(reprintRequests.requestedAt))
    .limit(LIST_LIMIT)
  return rows.map(row => ({
    id: row.request.id,
    kind: row.request.kind,
    poId: row.poId,
    number: row.number,
    producer: row.producer,
    label: row.request.label,
    index: row.request.cartonIndex,
    reason: row.request.reason,
    by: row.by,
    at: row.request.requestedAt.toISOString(),
    status: row.request.status,
    decidedBy: row.decidedBy,
    decidedAt: row.request.decidedAt?.toISOString() ?? null,
    note: row.request.decisionNote,
    shipmentId: row.request.shipmentId,
    version: row.request.version,
  }))
}

export const reprintViewOf = async (id: string): Promise<ReprintView> => {
  const [view] = await reprintViews(eq(reprintRequests.id, id))
  if (!view) throw new AppError('NOT_FOUND', { message: 'Permintaan tidak ditemukan.' })
  return view
}

export const shipmentReprints = async (ctx: AuthContext): Promise<ReprintView[]> => {
  const own = ctx.role === 'superadmin' ? undefined : eq(reprintRequests.producerId, ctx.producer?.id ?? '')
  return sortReprints(await reprintViews(and(eq(reprintRequests.kind, 'sj'), own)), ctx.role === 'superadmin' ? 'superadmin' : 'admin')
}

export const pendingReprints = async (ctx: AuthContext, status?: ReprintStatus): Promise<ReprintView[]> => {
  if (ctx.role !== 'superadmin') throw new AppError('FORBIDDEN')
  return sortReprints(await reprintViews(status ? eq(reprintRequests.status, status) : undefined), 'superadmin')
}

export const decideReprint = async (ctx: AuthContext, id: string, input: { version: number; approve: boolean; note: string }, meta: RequestMeta, now = new Date()): Promise<ReprintView> => {
  if (ctx.role !== 'superadmin') throw new AppError('FORBIDDEN')
  const note = input.note.trim()
  await db().transaction(async tx => {
    const [row] = await tx.select().from(reprintRequests).where(eq(reprintRequests.id, id)).for('update')
    if (!row) throw new AppError('NOT_FOUND', { message: 'Permintaan tidak ditemukan.' })
    if (row.status !== 'menunggu') throw invalid('Permintaan ini sudah diputuskan.')
    if (row.version !== input.version) throw new AppError('VERSION_CONFLICT')
    if (!input.approve && note.length < 3) throw invalid('Isi alasan penolakan.')
    await tx
      .update(reprintRequests)
      .set({ status: input.approve ? 'disetujui' : 'ditolak', decidedBy: ctx.userId, decidedAt: now, decisionNote: note || null, version: row.version + 1 })
      .where(eq(reprintRequests.id, id))
    await recordAudit(
      tx,
      meta,
      { action: input.approve ? 'reprint.approved' : 'reprint.rejected', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'reprint_request', targetId: id, reason: note || undefined, after: { label: row.label } },
      now,
    )
  })
  return reprintViewOf(id)
}
