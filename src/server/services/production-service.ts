import { and, eq } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { labelWeightOf } from '@/domain/packing/weight'
import { pcsInCarton } from '@/domain/po/cartons'
import type { BatchSize, SheetKind } from '@/domain/po/batch-sheet'
import { REPRINT_CHUNK, reprintLeft } from '@/domain/po/reprint'
import { preparationMessage, shortDate, validateLots, type LotInput } from '@/domain/po/lots'
import { recordAudit, type RequestMeta } from '../audit'
import { config } from '../config'
import { db, type Executor } from '../db/client'
import { batchLabelPrints, cartonPrints, cartons, dataSourceActive, productionJobs, purchaseOrders, reprintRequests } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { reprintPermitOf, type CartonRecord } from './job-records'
import { labelRunFor, labelsAt, withLabelRetry } from './label-run-service'
import { findVisible, jakartaToday, labelSubjectOf, loadPoState, purchaseOrderDetail, requireCurrentIssue, type PoDetail, type PoState } from './po-service'

export type StickerData = {
  index: number
  total: number
  code: string
  number: string
  product: string
  variant: string
  qty: number
  box: 'L' | 'XL' | null
  ean13: string
  bn: string
  ed: string
  producerLabel: string
  barcode: string | null
  weightGrams: number | null
}

export type PrintRequest = ({ from: number; to: number } | { requestId: string }) & { issue?: number }

const ownProducer = (ctx: AuthContext): string => {
  if (!ctx.producer) throw new AppError('FORBIDDEN')
  return ctx.producer.id
}

export const lockedState = async (executor: Executor, ctx: AuthContext, poId: string, now: Date, issue?: number) => {
  await executor.select({ source: dataSourceActive.source }).from(dataSourceActive).orderBy(dataSourceActive.source).for('share')
  const [po] = await executor.select({ producerId: purchaseOrders.producerId, number: purchaseOrders.number, issue: purchaseOrders.issue }).from(purchaseOrders).where(eq(purchaseOrders.id, poId)).for('update')
  if (!po || po.producerId !== ctx.producer?.id) throw new AppError('NOT_FOUND')
  requireCurrentIssue(po.issue, issue)
  const [job] = await executor
    .select()
    .from(productionJobs)
    .where(and(eq(productionJobs.producerId, po.producerId), eq(productionJobs.number, po.number), eq(productionJobs.active, true)))
    .for('update')
  return { state: findVisible(ctx, await loadPoState(executor, now, { producerId: po.producerId, number: po.number }), poId), job: job ?? null }
}

const preparationProblems = (state: PoState): string[] => state.row.issues

const lotOf = (state: PoState, index: number) => state.job?.lots.find(lot => index >= lot.from && index <= lot.to)

export const saveLots = async (ctx: AuthContext, poId: string, input: LotInput[], meta: RequestMeta, now = new Date(), issue?: number): Promise<PoDetail> => {
  ownProducer(ctx)
  await db().transaction(async tx => {
    const { state, job: existing } = await lockedState(tx, ctx, poId, now, issue)
    const problems = preparationProblems(state)
    if (problems.length > 0) throw new AppError('VALIDATION_FAILED', { message: preparationMessage(problems) })
    const printedCartons = state.job?.cartons.filter(carton => carton.prints.length > 0) ?? []
    const printed = new Map(printedCartons.map(carton => [carton.index, lotOf(state, carton.index)?.bn ?? '']))
    const result = validateLots(input, { total: state.totals.total, today: jakartaToday(now), code: state.row.productCode, manufacturerNo: state.producer.manufacturerNo, printed })
    if ('problem' in result) throw new AppError('VALIDATION_FAILED', { message: result.problem })
    const lots = result.lots.map(lot => ({ ...lot, by: ctx.name, at: now.toISOString() }))
    const snapshot = existing && printedCartons.length > 0 ? existing.snapshot : state.current
    if (existing) {
      await tx
        .update(productionJobs)
        .set({ lots, snapshot, version: existing.version + 1, updatedAt: now, updatedBy: ctx.userId })
        .where(eq(productionJobs.id, existing.id))
    } else {
      await tx.insert(productionJobs).values({ id: newId(), producerId: state.row.producerId, number: state.row.number, issue: state.row.issue, snapshot, lots, createdAt: now, updatedAt: now, updatedBy: ctx.userId })
    }
    await recordAudit(
      tx,
      meta,
      {
        action: 'po.lots_saved',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'purchase_order',
        targetId: state.row.number.slice(0, 64),
        after: { number: state.row.number, lots: lots.map(lot => ({ bn: lot.bn, from: lot.from, to: lot.to })) },
      },
      now,
    )
  })
  return purchaseOrderDetail(ctx, poId, now)
}

const boxLetter = (box: string | null): 'L' | 'XL' | null => (box === 'Kardus XL' ? 'XL' : box === 'Kardus L' ? 'L' : null)

export const labelWeight = (state: PoState, index: number): number | null => labelWeightOf(pcsInCarton(state.row.qty, state.row.perBox ?? 1, index), state.row.perBox, state.row.cartonWeightGrams)

const stickerOf = (state: PoState, index: number, code: string, barcode: string | null): StickerData => {
  const lot = lotOf(state, index)
  return {
    index,
    total: state.totals.total,
    code,
    number: state.row.number,
    product: state.row.product,
    variant: state.row.variant,
    qty: pcsInCarton(state.row.qty, state.row.perBox ?? 1, index),
    box: boxLetter(state.row.box),
    ean13: state.row.ean13 ?? '',
    bn: lot?.bn ?? '',
    ed: lot ? shortDate(lot.ed) : '',
    producerLabel: state.producer.labelName ?? state.producer.name.toUpperCase(),
    barcode,
    weightGrams: labelWeight(state, index),
  }
}

const lockedRequest = async (executor: Executor, requestId: string, jobId: string, kind: 'label' | 'batch') => {
  const [row] = await executor.select().from(reprintRequests).where(eq(reprintRequests.id, requestId)).for('update')
  return row && row.jobId === jobId && row.kind === kind ? row : null
}

const nextReprint = async (executor: Executor, requestId: string, job: { id: string; cartons: CartonRecord[] }): Promise<CartonRecord[]> => {
  const request = await lockedRequest(executor, requestId, job.id, 'label')
  if (request?.status === 'dipakai') throw new AppError('VALIDATION_FAILED', { message: 'Semua label di pengajuan ini sudah dicetak.' })
  if (!request || (request.status !== 'disetujui' && request.status !== 'sebagian')) throw new AppError('VALIDATION_FAILED', { message: 'Cetak ulang belum disetujui Superadmin.' })
  const permit = reprintPermitOf(request)
  if (permit.pending.length > 0) throw new AppError('VALIDATION_FAILED', { message: 'Isi dulu: tercetak sampai kardus berapa?' })
  const shipped = new Set(job.cartons.filter(carton => carton.status === 'terkirim').map(carton => carton.index))
  const chunk = reprintLeft(permit, shipped).slice(0, REPRINT_CHUNK)
  if (chunk.length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Kardus di pengajuan ini sudah Terkirim.' })
  await executor
    .update(reprintRequests)
    .set({ pendingIndexes: chunk, version: request.version + 1 })
    .where(eq(reprintRequests.id, request.id))
  return job.cartons.filter(carton => chunk.includes(carton.index))
}

const markUsed = async (executor: Executor, row: typeof reprintRequests.$inferSelect, now: Date): Promise<void> => {
  await executor.update(reprintRequests).set({ status: 'dipakai', usedAt: now, version: row.version + 1 }).where(eq(reprintRequests.id, row.id))
}

export const printLabels = async (ctx: AuthContext, poId: string, request: PrintRequest, meta: RequestMeta, now = new Date()): Promise<{ runId: string; message: string; stickers: StickerData[]; detail: PoDetail }> => {
  ownProducer(ctx)
  const runId = newId()
  const print = async (tx: Executor): Promise<StickerData[]> => {
    const { state, job } = await lockedState(tx, ctx, poId, now, request.issue)
    if (!job || !state.job) throw new AppError('VALIDATION_FAILED', { message: 'Isi tanggal produksi dulu. Label belum bisa dicetak.' })
    if (state.changes.length > 0) throw new AppError('VALIDATION_FAILED', { message: `PO berubah di Bluecore: ${state.changes.join(', ')}. Simpan ulang tanggal produksi supaya memakai data baru.` })
    const lots = state.job.lots
    const existing = new Map(state.job.cartons.map(carton => [carton.index, carton]))

    if ('requestId' in request) return (await nextReprint(tx, request.requestId, state.job)).map(carton => stickerOf(state, carton.index, carton.code, carton.barcode))

    const targets: number[] = []
    for (let index = Math.max(1, request.from); index <= Math.min(state.totals.total, request.to); index++) if (!existing.has(index)) targets.push(index)
    if (targets.length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Pilih kardus yang dicetak.' })
    const missingLot = targets.find(index => !lotOf(state, index))
    if (missingLot !== undefined) throw new AppError('VALIDATION_FAILED', { message: `Kardus ${missingLot} belum punya tanggal produksi. Label belum bisa dicetak.` })
    const subject = labelSubjectOf(state, state.job)
    const { run, shiftedFrom } = await labelRunFor(tx, subject)
    const rows = targets.map(index => ({
      id: newId(),
      jobId: job.id,
      index,
      ...labelsAt(
        subject,
        run,
        index,
        lots.findIndex(lot => index >= lot.from && index <= lot.to),
      ),
      createdAt: now,
    }))
    if (!subject.run) {
      await tx.update(productionJobs).set({ labelYear: run.year, labelBatch: run.batch, labelSuffix: run.suffix }).where(eq(productionJobs.id, job.id))
      if (shiftedFrom !== null || run.suffix !== subject.issue)
        await recordAudit(
          tx,
          meta,
          {
            action: 'po.barcode_shifted',
            outcome: 'success',
            actorUserId: ctx.userId,
            actorSessionId: ctx.sessionId,
            targetType: 'purchase_order',
            targetId: state.row.number.slice(0, 64),
            after: { number: state.row.number, producer: state.producer.name, batch: run.batch, from: shiftedFrom ?? run.batch, suffix: run.suffix },
          },
          now,
        )
    }
    await tx.insert(cartons).values(rows)
    await tx.insert(cartonPrints).values(rows.map(row => ({ id: newId(), cartonId: row.id, runId, printedAt: now, printedBy: ctx.userId, reason: null, barcode: row.barcode, weightGrams: labelWeight(state, row.index) })))
    await recordAudit(
      tx,
      meta,
      { action: 'po.labels_printed', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', targetId: state.row.number.slice(0, 64), after: { number: state.row.number, cartons: targets, runId } },
      now,
    )
    return rows.map(row => stickerOf(state, row.index, row.code, row.barcode))
  }
  const stickers = await withLabelRetry(() => db().transaction(print))
  const message = `${stickers.length} label dikirim ke dialog cetak.`
  return { runId, message, stickers, detail: await purchaseOrderDetail(ctx, poId, now) }
}

export const printBatchLabels = async (
  ctx: AuthContext,
  poId: string,
  input: { size: BatchSize; sheet?: SheetKind; requestId?: string; issue?: number },
  meta: RequestMeta,
  now = new Date(),
  allowTomJerry = config().labelBatchTomJerry,
): Promise<{ bn: string; ed: string; count: number; message: string; detail: PoDetail }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Label batch dicetak admin produsen.' })
  const sheet = input.sheet ?? 'a3'
  if (sheet === 'tj' && !allowTomJerry) throw new AppError('VALIDATION_FAILED', { message: 'Lembar Tom & Jerry tidak aktif.' })
  const printed = await db().transaction(async tx => {
    const { state, job } = await lockedState(tx, ctx, poId, now, input.issue)
    const lot = state.job?.lots[0]
    if (!job || !state.job || !lot) throw new AppError('VALIDATION_FAILED', { message: 'Isi tanggal produksi dulu. Label batch belum bisa dicetak.' })
    const asked = state.job.batchLabels.length > 0 && input.requestId ? await lockedRequest(tx, input.requestId, job.id, 'batch') : null
    const approved = asked?.status === 'disetujui' ? asked : null
    if (state.job.batchLabels.length > 0 && !approved) throw new AppError('VALIDATION_FAILED', { message: 'Label batch PO ini sudah dicetak. Ajukan cetak ulang ke Superadmin.' })
    if (approved) await markUsed(tx, approved, now)
    await tx.insert(batchLabelPrints).values({ id: newId(), jobId: job.id, size: input.size, sheet, printedAt: now, printedBy: ctx.userId, reprintRequestId: approved?.id ?? null })
    await recordAudit(
      tx,
      meta,
      { action: 'po.batch_labels_printed', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', targetId: state.row.number.slice(0, 64), after: { number: state.row.number, size: input.size, sheet, count: state.row.qty } },
      now,
    )
    return { bn: lot.bn, ed: shortDate(lot.ed), count: state.row.qty }
  })
  return { ...printed, message: `${printed.count.toLocaleString('id-ID')} stiker batch dikirim ke dialog cetak.`, detail: await purchaseOrderDetail(ctx, poId, now) }
}
