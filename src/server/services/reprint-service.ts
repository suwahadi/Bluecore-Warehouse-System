import { and, desc, eq, gte, inArray, or, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/mysql-core'
import { AppError } from '@/domain/errors'
import { reprintLeft, reprintTargets, sortReprints, type ReprintStatus, type ReprintView } from '@/domain/po/reprint'
import { rangesText } from '@/domain/shipping/sheet'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { cartonPrints, cartons, producers, productionJobs, purchaseOrders, reprintRequests, users } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { reprintPermitOf, type PoJob } from './job-records'
import { purchaseOrderDetail, type PoDetail, type PoState } from './po-service'
import { labelWeight, lockedState } from './production-service'

const LIST_LIMIT = 200
const LABEL_LIMIT = 160
const REJECTED_SHOWN_MS = 7 * 24 * 60 * 60_000
const CLOSED_REQUEST = 'Pengajuan ini batal karena PO-nya di-reject atau dihapus.'

const invalid = (message: string) => new AppError('VALIDATION_FAILED', { message })

export type ReprintInput = ({ kind: 'label'; from: number; to: number } | { kind: 'batch' }) & { reason: string; issue?: number }

type RequestedJob = { state: PoState; job: PoJob }

const requestedCartons = async (tx: Executor, { state, job }: RequestedJob, range: { from: number; to: number }): Promise<number[]> => {
  const known = new Map(job.cartons.map(carton => [carton.index, carton]))
  const all = Array.from({ length: state.totals.total }, (_, offset) => ({ index: offset + 1, printed: (known.get(offset + 1)?.prints.length ?? 0) > 0, shipped: known.get(offset + 1)?.status === 'terkirim' }))
  const { eligible } = reprintTargets(all, range.from, range.to)
  if (eligible.length === 0) throw invalid('Tidak ada label yang bisa diajukan di rentang ini.')
  const open = await tx
    .select()
    .from(reprintRequests)
    .where(and(eq(reprintRequests.jobId, job.id), eq(reprintRequests.kind, 'label'), inArray(reprintRequests.status, ['menunggu', 'disetujui', 'sebagian'])))
  const reserved = new Set(open.map(reprintPermitOf).flatMap(permit => permit.cartons.filter(index => !permit.used.includes(index))))
  const overlap = eligible.filter(index => reserved.has(index))
  if (overlap.length > 0) throw invalid(`Kardus ${rangesText(overlap)} masih ada di pengajuan cetak ulang lain.`)
  return eligible
}

const cartonsLabel = (number: string, indexes: number[]): string => {
  const label = `Label ${number} · Kardus ${rangesText(indexes)}`
  return label.length <= LABEL_LIMIT ? label : `Label ${number} · ${indexes.length} kardus`
}

const requireBatchRequest = async (tx: Executor, job: PoJob): Promise<void> => {
  if (job.batchLabels.length === 0) throw invalid('Label batch PO ini belum dicetak.')
  const [open] = await tx
    .select({ id: reprintRequests.id })
    .from(reprintRequests)
    .where(and(eq(reprintRequests.jobId, job.id), eq(reprintRequests.kind, 'batch'), inArray(reprintRequests.status, ['menunggu', 'disetujui'])))
    .limit(1)
  if (open) throw invalid('Permintaan cetak ulang ini sudah ada dan belum dipakai.')
}

export const requestReprint = async (ctx: AuthContext, poId: string, input: ReprintInput, meta: RequestMeta, now = new Date()): Promise<PoDetail> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Cetak ulang diajukan Admin produsen.' })
  const reason = input.reason.trim()
  if (reason.length < 3) throw invalid('Isi alasan cetak ulang.')
  await db().transaction(async tx => {
    const { state } = await lockedState(tx, ctx, poId, now, input.issue)
    const { job } = state
    if (!job) throw invalid('Isi tanggal produksi dulu. Label belum bisa dicetak.')
    if (input.kind === 'batch') await requireBatchRequest(tx, job)
    const cartonIndexes = input.kind === 'label' ? await requestedCartons(tx, { state, job }, input) : []
    const label = input.kind === 'label' ? cartonsLabel(state.row.number, cartonIndexes) : `Label batch ${state.row.number}`
    const id = newId()
    await tx.insert(reprintRequests).values({ id, producerId: state.row.producerId, jobId: job.id, kind: input.kind, cartonIndexes, usedIndexes: [], pendingIndexes: [], label, reason, requestedBy: ctx.userId, requestedAt: now })
    await recordAudit(
      tx,
      meta,
      { action: 'reprint.requested', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', targetId: state.row.number.slice(0, 64), reason, after: { id, label } },
      now,
    )
  })
  return purchaseOrderDetail(ctx, poId, now)
}

const ownedRequest = async (ctx: AuthContext, requestId: string): Promise<{ poId: string; jobId: string }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN')
  const [row] = await db()
    .select({ jobId: reprintRequests.jobId, poId: purchaseOrders.id })
    .from(reprintRequests)
    .innerJoin(productionJobs, eq(productionJobs.id, reprintRequests.jobId))
    .leftJoin(purchaseOrders, and(eq(purchaseOrders.producerId, productionJobs.producerId), eq(purchaseOrders.number, productionJobs.number)))
    .where(and(eq(reprintRequests.id, requestId), eq(reprintRequests.kind, 'label'), eq(reprintRequests.producerId, ctx.producer.id)))
  if (!row) throw new AppError('NOT_FOUND', { message: 'Permintaan tidak ditemukan.' })
  if (!row.poId) throw invalid(CLOSED_REQUEST)
  return { poId: row.poId, jobId: row.jobId }
}

export const confirmReprint = async (ctx: AuthContext, requestId: string, input: { version: number; lastPrinted: number | null }, meta: RequestMeta, now = new Date()): Promise<PoDetail> => {
  const { poId, jobId } = await ownedRequest(ctx, requestId)
  await db().transaction(async tx => {
    const { state } = await lockedState(tx, ctx, poId, now)
    const { job } = state
    if (job?.id !== jobId) throw invalid(CLOSED_REQUEST)
    const [request] = await tx.select().from(reprintRequests).where(eq(reprintRequests.id, requestId)).for('update')
    if (!request) throw new AppError('NOT_FOUND', { message: 'Permintaan tidak ditemukan.' })
    if (request.version !== input.version) throw new AppError('VERSION_CONFLICT')
    const permit = reprintPermitOf(request)
    if (permit.pending.length === 0) throw invalid('Tidak ada label yang menunggu jawaban.')
    const last = input.lastPrinted
    if (last !== null && !permit.pending.includes(last)) throw invalid(`Pilih salah satu dari kardus ${rangesText(permit.pending)}.`)
    const printed = job.cartons.filter(carton => last !== null && carton.index <= last && permit.pending.includes(carton.index))
    const used = [...new Set([...permit.used, ...printed.map(carton => carton.index)])].sort((a, b) => a - b)
    const shipped = new Set(job.cartons.filter(carton => carton.status === 'terkirim').map(carton => carton.index))
    const left = reprintLeft({ ...permit, used, pending: [] }, shipped)
    const status = used.length === 0 ? 'disetujui' : left.length === 0 ? 'dipakai' : 'sebagian'
    await tx
      .update(reprintRequests)
      .set({ usedIndexes: used, pendingIndexes: [], status, usedAt: status === 'dipakai' ? now : null, version: request.version + 1 })
      .where(eq(reprintRequests.id, requestId))
    const runId = newId()
    if (printed.length > 0)
      await tx.insert(cartonPrints).values(printed.map(carton => ({ id: newId(), cartonId: carton.id, runId, printedAt: now, printedBy: ctx.userId, reason: request.reason, barcode: carton.barcode, weightGrams: labelWeight(state, carton.index) })))
    await recordAudit(
      tx,
      meta,
      {
        action: 'po.label_reprinted',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'purchase_order',
        targetId: state.row.number.slice(0, 64),
        reason: request.reason,
        after: { number: state.row.number, requestId, sent: permit.pending, cartons: printed.map(carton => carton.index), runId },
      },
      now,
    )
  })
  return purchaseOrderDetail(ctx, poId, now)
}

const requester = alias(users, 'requester')
const decider = alias(users, 'decider')

const reprintRows = async (where: SQL | undefined) =>
  db()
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

const viewOf = (row: Awaited<ReturnType<typeof reprintRows>>[number]): ReprintView => ({
  id: row.request.id,
  kind: row.request.kind,
  poId: row.poId,
  number: row.number,
  producer: row.producer,
  label: row.request.label,
  ...reprintPermitOf(row.request),
  reason: row.request.reason,
  by: row.by,
  at: row.request.requestedAt.toISOString(),
  status: row.request.status,
  decidedBy: row.decidedBy,
  decidedAt: row.request.decidedAt?.toISOString() ?? null,
  note: row.request.decisionNote,
  shipmentId: row.request.shipmentId,
  version: row.request.version,
})

const reprintViews = async (where: SQL | undefined): Promise<ReprintView[]> => (await reprintRows(where)).map(viewOf)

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

const shippedByJob = async (jobIds: string[]): Promise<Map<string, Set<number>>> => {
  if (jobIds.length === 0) return new Map()
  const rows = await db()
    .select({ jobId: cartons.jobId, index: cartons.index })
    .from(cartons)
    .where(and(inArray(cartons.jobId, jobIds), eq(cartons.status, 'terkirim')))
  return new Map([...Map.groupBy(rows, row => row.jobId)].map(([jobId, shipped]) => [jobId, new Set(shipped.map(row => row.index))]))
}

const nothingLeft = (view: ReprintView, shipped: ReadonlySet<number>): boolean =>
  view.kind === 'label' && (view.status === 'disetujui' || view.status === 'sebagian') && view.pending.length === 0 && reprintLeft(view, shipped).length === 0

export const ownReprints = async (ctx: AuthContext, now = new Date()): Promise<ReprintView[]> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN')
  const open = inArray(reprintRequests.status, ['menunggu', 'disetujui', 'sebagian'])
  const justRejected = and(eq(reprintRequests.status, 'ditolak'), gte(reprintRequests.decidedAt, new Date(now.getTime() - REJECTED_SHOWN_MS)))
  const rows = (await reprintRows(and(eq(reprintRequests.producerId, ctx.producer.id), or(open, justRejected)))).map(row => ({ jobId: row.request.jobId, view: viewOf(row) }))
  const shipped = await shippedByJob([...new Set(rows.map(row => row.jobId))])
  return sortReprints(
    rows.filter(row => !nothingLeft(row.view, shipped.get(row.jobId) ?? new Set())).map(row => row.view),
    'admin',
  )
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
