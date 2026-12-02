import { and, eq, inArray } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { labelWeightOf } from '@/domain/packing/weight'
import { cartonBarcode14 } from '@/domain/po/barcode'
import { cartonCode, pcsInCarton, serialOf } from '@/domain/po/cartons'
import type { BatchSize, SheetKind } from '@/domain/po/batch-sheet'
import { preparationMessage, shortDate, validateLots, type LotInput } from '@/domain/po/lots'
import { recordAudit, type RequestMeta } from '../audit'
import { config } from '../config'
import { db, type Executor } from '../db/client'
import { duplicateIndex, duplicateValue } from '../db-errors'
import { batchLabelPrints, cartonPrints, cartons, dataSourceActive, productionJobs, purchaseOrders, reprintRequests } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { findVisible, jakartaToday, loadPoState, purchaseOrderDetail, type PoDetail, type PoState } from './po-service'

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

export type PrintRequest = { from: number; to: number } | { index: number; requestId: string }

const ownProducer = (ctx: AuthContext): string => {
  if (!ctx.producer) throw new AppError('FORBIDDEN')
  return ctx.producer.id
}

export const lockedState = async (executor: Executor, ctx: AuthContext, poId: string, now: Date) => {
  await executor.select({ source: dataSourceActive.source }).from(dataSourceActive).orderBy(dataSourceActive.source).for('share')
  const [po] = await executor.select({ producerId: purchaseOrders.producerId, number: purchaseOrders.number }).from(purchaseOrders).where(eq(purchaseOrders.id, poId)).for('update')
  if (!po || po.producerId !== ctx.producer?.id) throw new AppError('NOT_FOUND')
  const [job] = await executor
    .select()
    .from(productionJobs)
    .where(and(eq(productionJobs.producerId, po.producerId), eq(productionJobs.number, po.number)))
    .for('update')
  return { state: findVisible(ctx, await loadPoState(executor, now, { producerId: po.producerId, number: po.number }), poId), job: job ?? null }
}

const preparationProblems = (state: PoState): string[] => state.row.issues

const lotOf = (state: PoState, index: number) => state.job?.lots.find(lot => index >= lot.from && index <= lot.to)

export const saveLots = async (ctx: AuthContext, poId: string, input: LotInput[], meta: RequestMeta, now = new Date()): Promise<PoDetail> => {
  ownProducer(ctx)
  await db().transaction(async tx => {
    const { state, job: existing } = await lockedState(tx, ctx, poId, now)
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
      await tx.insert(productionJobs).values({ id: newId(), producerId: state.row.producerId, number: state.row.number, snapshot, lots, createdAt: now, updatedAt: now, updatedBy: ctx.userId })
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

const labelWeight = (state: PoState, index: number): number | null => labelWeightOf(pcsInCarton(state.row.qty, state.row.perBox ?? 1, index), state.row.perBox, state.row.cartonWeightGrams)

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

const codeOf = (state: PoState, index: number): string => {
  try {
    return cartonCode(state.producer.code, state.row.issued, state.row.number, index)
  } catch (error) {
    throw new AppError('VALIDATION_FAILED', { message: error instanceof Error ? error.message : 'Kode kardus belum bisa dibuat.' })
  }
}

const approvedRequest = async (executor: Executor, requestId: string, jobId: string, kind: 'label' | 'batch', index: number | null) => {
  const [row] = await executor.select().from(reprintRequests).where(eq(reprintRequests.id, requestId)).for('update')
  if (!row || row.jobId !== jobId || row.kind !== kind || row.status !== 'disetujui' || row.cartonIndex !== index) return null
  return row
}

const markUsed = async (executor: Executor, row: typeof reprintRequests.$inferSelect, now: Date): Promise<void> => {
  await executor.update(reprintRequests).set({ status: 'dipakai', usedAt: now, version: row.version + 1 }).where(eq(reprintRequests.id, row.id))
}

export const printLabels = async (ctx: AuthContext, poId: string, request: PrintRequest, meta: RequestMeta, now = new Date()): Promise<{ runId: string; message: string; stickers: StickerData[]; detail: PoDetail }> => {
  ownProducer(ctx)
  const runId = newId()
  const stickers = await db().transaction(async tx => {
    const { state, job } = await lockedState(tx, ctx, poId, now)
    if (!job || !state.job) throw new AppError('VALIDATION_FAILED', { message: 'Isi tanggal produksi dulu. Label belum bisa dicetak.' })
    if (state.job.batchLabels.length === 0 && state.job.cartons.every(carton => carton.prints.length === 0)) throw new AppError('VALIDATION_FAILED', { message: 'Cetak label batch dulu.' })
    if (state.changes.length > 0) throw new AppError('VALIDATION_FAILED', { message: `PO berubah di Bluecore: ${state.changes.join(', ')}. Simpan ulang tanggal produksi supaya memakai data baru.` })
    const lots = state.job.lots
    const barcodeFor = (index: number): string => {
      try {
        return cartonBarcode14({ manufacturerNo: state.producer.manufacturerNo ?? 0, serial: serialOf(state.row.number) ?? 0, issuedYear: state.row.issued, batch: lots.findIndex(lot => index >= lot.from && index <= lot.to) + 1, index })
      } catch (error) {
        throw new AppError('VALIDATION_FAILED', { message: error instanceof Error ? error.message : 'Kode kardus belum bisa dibuat.' })
      }
    }
    const existing = new Map(state.job.cartons.map(carton => [carton.index, carton]))

    if ('requestId' in request) {
      const carton = existing.get(request.index)
      if (!carton || carton.prints.length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Pilih kardus yang dicetak.' })
      if (carton.status === 'selesai' || carton.status === 'terkirim') throw new AppError('VALIDATION_FAILED', { message: `Kardus ${request.index} sudah dipacking. Label tidak bisa dicetak ulang.` })
      const approved = await approvedRequest(tx, request.requestId, job.id, 'label', carton.index)
      if (!approved) throw new AppError('VALIDATION_FAILED', { message: `Kardus ${request.index} sudah pernah dicetak. Ajukan cetak ulang ke Superadmin.` })
      await markUsed(tx, approved, now)
      const barcode = barcodeFor(carton.index)
      await tx.insert(cartonPrints).values({ id: newId(), cartonId: carton.id, runId, printedAt: now, printedBy: ctx.userId, reason: approved.reason, barcode, weightGrams: labelWeight(state, carton.index) })
      await recordAudit(
        tx,
        meta,
        { action: 'po.label_reprinted', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', targetId: state.row.number.slice(0, 64), reason: approved.reason, after: { number: state.row.number, carton: carton.index, runId, requestId: approved.id } },
        now,
      )
      return [stickerOf(state, carton.index, carton.code, barcode)]
    }

    const targets: number[] = []
    for (let index = Math.max(1, request.from); index <= Math.min(state.totals.total, request.to); index++) if (!existing.has(index)) targets.push(index)
    if (targets.length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Pilih kardus yang dicetak.' })
    const missingLot = targets.find(index => !lotOf(state, index))
    if (missingLot !== undefined) throw new AppError('VALIDATION_FAILED', { message: `Kardus ${missingLot} belum punya tanggal produksi. Label belum bisa dicetak.` })
    const codes = targets.map(index => codeOf(state, index))
    const [taken] = await tx.select({ code: cartons.code }).from(cartons).where(inArray(cartons.code, codes))
    if (taken) throw new AppError('VALIDATION_FAILED', { message: `Kode kardus ${taken.code} sudah dipakai PO lain.` })
    const rows = targets.map((index, position) => ({ id: newId(), jobId: job.id, index, code: codes[position] ?? '', createdAt: now }))
    try {
      await tx.insert(cartons).values(rows)
    } catch (error) {
      if (duplicateIndex(error) !== 'cartons_code_unique') throw error
      const code = duplicateValue(error)
      throw new AppError('VALIDATION_FAILED', { message: code ? `Kode kardus ${code} sudah dipakai PO lain.` : 'Kode kardus sudah dipakai PO lain.' })
    }
    await tx.insert(cartonPrints).values(rows.map(row => ({ id: newId(), cartonId: row.id, runId, printedAt: now, printedBy: ctx.userId, reason: null, barcode: barcodeFor(row.index), weightGrams: labelWeight(state, row.index) })))
    await recordAudit(
      tx,
      meta,
      { action: 'po.labels_printed', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', targetId: state.row.number.slice(0, 64), after: { number: state.row.number, cartons: targets, runId } },
      now,
    )
    return rows.map(row => stickerOf(state, row.index, row.code, barcodeFor(row.index)))
  })
  const message = `${stickers.length} label dikirim ke dialog cetak.`
  return { runId, message, stickers, detail: await purchaseOrderDetail(ctx, poId, now) }
}

export const printBatchLabels = async (
  ctx: AuthContext,
  poId: string,
  input: { size: BatchSize; sheet?: SheetKind; requestId?: string },
  meta: RequestMeta,
  now = new Date(),
  allowTomJerry = config().labelBatchTomJerry,
): Promise<{ bn: string; ed: string; count: number; message: string; detail: PoDetail }> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Label batch dicetak admin produsen.' })
  const sheet = input.sheet ?? 'a3'
  if (sheet === 'tj' && !allowTomJerry) throw new AppError('VALIDATION_FAILED', { message: 'Lembar Tom & Jerry tidak aktif.' })
  const printed = await db().transaction(async tx => {
    const { state, job } = await lockedState(tx, ctx, poId, now)
    const lot = state.job?.lots[0]
    if (!job || !state.job || !lot) throw new AppError('VALIDATION_FAILED', { message: 'Isi tanggal produksi dulu. Label batch belum bisa dicetak.' })
    const approved = state.job.batchLabels.length > 0 && input.requestId ? await approvedRequest(tx, input.requestId, job.id, 'batch', null) : null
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
