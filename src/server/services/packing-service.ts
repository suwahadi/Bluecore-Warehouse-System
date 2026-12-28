import { and, asc, count, desc, eq, gte, inArray, lt } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { ADMIN_STATION, lockHeld } from '@/domain/packing/lock'
import { nextCartonMessage, pickNextCarton, retargetProblem, type CartonStatusKey, type NextCandidate } from '@/domain/packing/next-carton'
import { holdProblem } from '@/domain/packing/notes'
import { recordingProblem, type RecordingData, type RecordingMarker } from '@/domain/packing/recording'
import { labelWeightOf, manualConfirmMessage, weightCheck, weightMismatchMessage } from '@/domain/packing/weight'
import { dashedCartonCode, matchTypedPo, parseManualEntry } from '@/domain/packing/scan'
import { cartonBarcode14, cartonBarcodeKey, parseCartonBarcode14 } from '@/domain/po/barcode'
import { cartonTotals, pcsInCarton, serialOf } from '@/domain/po/cartons'
import { DELETED_PO } from '@/domain/po/closure'
import { shortDate } from '@/domain/po/lots'
import { labelYearOf } from '@/domain/po/number'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { cartonLacks, cartonPrints, cartons, dataSourceActive, packingCancellations, packingHolds, producers, productionJobs, purchaseOrders, recordings, users } from '../db/schema'
import { newId } from '../security'
import type { AuthContext } from '../sessions'
import { requireFreshPassword } from '../guards'
import { closedJobMessage, closuresByKey, rejectedLabelsOf } from './closure-service'
import { jakartaToday, loadPoState, purchaseOrderDetail, type PoDetail, type PoState } from './po-service'

export type WeightConfirmation = { check: 'menyimpang' | 'manual'; labelGrams: number | null }

export type PoCartonRow = { index: number; status: CartonStatusKey | 'belum'; qty: number; scanned: number | null }

export type PackingCarton = {
  id: string
  code: string
  barcode: string | null
  index: number
  total: number
  number: string
  issue: number
  producer: string
  product: string
  variant: string
  ean13: string
  qty: number
  box: string | null
  bn: string
  ed: string
  label: string | null
  labelWeightGrams: number | null
  rejectedLabels: string[]
  poCartons: PoCartonRow[]
}

export type StationOverview = {
  station: string
  doneToday: Array<{ number: string; issue: number; index: number; total: number; product: string; variant: string; weightGrams: number }>
  pending: Array<{ number: string; issue: number; index: number; total: number; product: string; variant: string }>
  pendingTotal: number
}

const NO_STATION = 'Akun ini belum punya stasiun packing aktif. Minta Admin mengatur stasiun di Akun & Stasiun, lalu masuk lagi.'
const NOT_PRINTED = 'Label kardus ini belum dicetak admin atau milik produsen lain.'
const UNKNOWN_BARCODE = 'Barcode kardus ini belum dikenal: label belum dicetak admin atau milik produsen lain.'
const CLOSE_LABEL = 'Untuk menutup, scan BARCODE KARDUS di stiker PRODUKSI kardus ini.'
const PENDING_LIMIT = 30

export const requirePacker = (ctx: AuthContext): { producerId: string; station: string } => {
  if (ctx.role === 'superadmin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Superadmin melihat tanpa mengubah.' })
  if (!ctx.permissions.includes('floor.packing')) throw new AppError('FORBIDDEN')
  if (ctx.role === 'admin') return { producerId: ctx.producer.id, station: ADMIN_STATION }
  if (!ctx.stationCode) throw new AppError('VALIDATION_FAILED', { message: NO_STATION })
  return { producerId: ctx.producer.id, station: ctx.stationCode }
}

export const notHolding = (): AppError => new AppError('VALIDATION_FAILED', { message: 'Kardus ini tidak sedang dikerjakan akun Anda.' })

const invalid = (message: string): AppError => new AppError('VALIDATION_FAILED', { message })

type Job = { jobId: string; number: string }

type Target = Job & { cartonId: string }

type OpenRequest = { job: Job; cartonId: string | null; label: string | null }

type CartonRow = typeof cartons.$inferSelect

const producerJobs = (producerId: string) => eq(productionJobs.producerId, producerId)

const activeJobs = (producerId: string) => and(producerJobs(producerId), eq(productionJobs.active, true))

const unknownBarcodeMessage = async (producerId: string, barcode: string): Promise<string> => {
  const decoded = parseCartonBarcode14(barcode)
  const [producer] = await db().select({ manufacturerNo: producers.manufacturerNo }).from(producers).where(eq(producers.id, producerId))
  if (!decoded || !producer?.manufacturerNo) return UNKNOWN_BARCODE
  const orders = await db()
    .select({ number: purchaseOrders.number, issued: purchaseOrders.issued, qty: purchaseOrders.qty, perBox: purchaseOrders.perBox, labelYear: productionJobs.labelYear, labelBatch: productionJobs.labelBatch, lots: productionJobs.lots })
    .from(productionJobs)
    .innerJoin(purchaseOrders, and(eq(purchaseOrders.producerId, productionJobs.producerId), eq(purchaseOrders.number, productionJobs.number)))
    .where(activeJobs(producerId))
  const yearOf = (row: (typeof orders)[number]): string => String(row.labelYear ?? labelYearOf(row.number, row.issued) ?? '').slice(-2)
  const order = orders.find(row => serialOf(row.number) === decoded.serial && yearOf(row) === decoded.yy)
  const total = order?.perBox ? cartonTotals(order.qty, order.perBox).total : 0
  const ours = cartonBarcode14({ manufacturerNo: producer.manufacturerNo, serial: decoded.serial, issuedYear: `20${decoded.yy}`, batch: decoded.batch, index: decoded.index }) === barcode
  if (!order || !ours || decoded.index > total) return UNKNOWN_BARCODE
  const firstBatch = order.labelBatch ?? 1
  const batchKnown = decoded.batch >= firstBatch && decoded.batch < firstBatch + Math.max(1, order.lots.length)
  return batchKnown ? NOT_PRINTED : `Barcode kardus Kardus ${decoded.index}/${total} tidak cocok dengan BN di sistem. Lapor admin.`
}

const deletedPoMessage = async (producerId: string, typed: string): Promise<string | null> => {
  const deleted = [...(await closuresByKey(db())).values()].flatMap(closure => (closure.deleted?.producerId === producerId ? [closure.deleted] : []))
  return 'order' in matchTypedPo(typed, deleted) ? DELETED_PO : null
}

const resolveOpen = async (producerId: string, text: string): Promise<OpenRequest> => {
  const entry = parseManualEntry(text)
  if ('error' in entry) throw invalid(entry.error)
  const columns = { cartonId: cartons.id, jobId: cartons.jobId, number: productionJobs.number }
  if (entry.kind === 'carton-barcode') {
    const [found] = await db()
      .select(columns)
      .from(cartons)
      .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
      .where(and(eq(cartons.barcode, entry.barcode), producerJobs(producerId)))
      .limit(1)
    if (!found) throw invalid(await unknownBarcodeMessage(producerId, entry.barcode))
    return { job: found, cartonId: found.cartonId, label: entry.barcode }
  }
  if (entry.kind === 'carton-code') {
    const [found] = await db().select(columns).from(cartons).innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId)).where(and(eq(cartons.code, entry.code), producerJobs(producerId))).limit(1)
    if (!found) throw invalid(NOT_PRINTED)
    return { job: found, cartonId: found.cartonId, label: entry.code }
  }
  const jobs = await db().select({ jobId: productionJobs.id, number: productionJobs.number }).from(productionJobs).where(activeJobs(producerId))
  const match = matchTypedPo(entry.number, jobs)
  if ('error' in match) throw invalid((await deletedPoMessage(producerId, entry.number)) ?? match.error)
  return { job: match.order, cartonId: null, label: null }
}

const userName = async (executor: Executor, id: string | null): Promise<string> => {
  if (!id) return ''
  const [row] = await executor.select({ name: users.name }).from(users).where(eq(users.id, id))
  return row?.name ?? ''
}

const lockJob = async (executor: Executor, producerId: string, job: Job): Promise<void> => {
  await executor.select({ source: dataSourceActive.source }).from(dataSourceActive).orderBy(dataSourceActive.source).for('share')
  await executor.select({ id: purchaseOrders.id }).from(purchaseOrders).where(and(eq(purchaseOrders.producerId, producerId), eq(purchaseOrders.number, job.number))).for('update')
  await executor.select({ id: productionJobs.id }).from(productionJobs).where(eq(productionJobs.id, job.jobId)).for('update')
}

const lockedState = async (executor: Executor, producerId: string, job: Job, now: Date): Promise<PoState> => {
  const [state] = await loadPoState(executor, now, { producerId, number: job.number })
  if (!state?.job || state.job.id !== job.jobId) throw invalid((await closedJobMessage(executor, job.jobId)) ?? NOT_PRINTED)
  return state
}

const lockCarton = async (executor: Executor, producerId: string, target: Target, now: Date) => {
  await lockJob(executor, producerId, target)
  const [carton] = await executor.select().from(cartons).where(eq(cartons.id, target.cartonId)).for('update')
  if (!carton) throw invalid(NOT_PRINTED)
  return { carton, state: await lockedState(executor, producerId, target, now) }
}

const lockJobCartons = async (executor: Executor, producerId: string, job: Job, now: Date) => {
  await lockJob(executor, producerId, job)
  const rows = await executor.select().from(cartons).where(eq(cartons.jobId, job.jobId)).orderBy(asc(cartons.index)).for('update')
  return { rows, state: await lockedState(executor, producerId, job, now) }
}

const changeMessage = (state: PoState): string => `PO berubah di Bluecore: ${state.changes.join(', ')}. Simpan ulang tanggal produksi supaya memakai data baru.`

const finished = (status: CartonStatusKey): boolean => status === 'selesai' || status === 'terkirim'

const candidatesOf = (state: PoState, rows: CartonRow[]): Array<NextCandidate & { scanned: number | null }> => {
  const perBox = state.row.perBox ?? 1
  const byIndex = new Map(rows.map(row => [row.index, row]))
  return Array.from({ length: state.totals.total }, (_, position) => {
    const index = position + 1
    const row = byIndex.get(index)
    return { id: row?.id ?? '', index, status: row?.status ?? 'siap', packingBy: row?.packingBy ?? null, qty: pcsInCarton(state.row.qty, perBox, index), perBox, printed: row !== undefined, scanned: row?.scanned ?? null }
  })
}

const lastPrint = async (executor: Executor, cartonId: string) =>
  (
    await executor
      .select({ weightGrams: cartonPrints.weightGrams })
      .from(cartonPrints)
      .where(eq(cartonPrints.cartonId, cartonId))
      .orderBy(desc(cartonPrints.printedAt), desc(cartonPrints.id))
      .limit(1)
  )[0]

const packingCartonOf = async (executor: Executor, state: PoState, carton: CartonRow, rows: CartonRow[]): Promise<PackingCarton> => {
  const lot = state.job?.lots.find(candidate => carton.index >= candidate.from && carton.index <= candidate.to)
  const print = await lastPrint(executor, carton.id)
  const qty = pcsInCarton(state.row.qty, state.row.perBox ?? 1, carton.index)
  return {
    id: carton.id,
    code: carton.code,
    barcode: carton.barcode,
    index: carton.index,
    total: state.totals.total,
    number: state.row.number,
    issue: state.row.issue,
    producer: state.producer.name,
    product: state.row.product,
    variant: state.row.variant,
    ean13: state.row.ean13 ?? '',
    qty,
    box: state.row.box,
    bn: lot?.bn ?? '',
    ed: lot ? shortDate(lot.ed) : '',
    label: carton.packingLabel,
    labelWeightGrams: labelWeightOf(qty, state.row.perBox, print?.weightGrams ?? null),
    rejectedLabels: state.row.issue > 1 ? await rejectedLabelsOf(executor, state.row) : [],
    poCartons: candidatesOf(state, rows).map(row => ({ index: row.index, status: row.printed ? row.status : 'belum', qty: row.qty, scanned: row.scanned })),
  }
}

const pickFrom = (state: PoState, rows: CartonRow[], actorId: string): CartonRow => {
  const candidates = candidatesOf(state, rows)
  const next = pickNextCarton(candidates, actorId)
  if ('problem' in next) throw invalid(nextCartonMessage(next.problem, state.row.number, candidates.filter(row => finished(row.status)).length, state.totals.total))
  const picked = rows.find(row => row.id === next.id)
  if (!picked) throw invalid(NOT_PRINTED)
  return picked
}

export const openCarton = async (ctx: AuthContext, input: { text: string }, meta: RequestMeta, now = new Date()): Promise<{ openId: string; carton: PackingCarton }> => {
  const { producerId, station } = requirePacker(ctx)
  const request = await resolveOpen(producerId, input.text)
  return db().transaction(async tx => {
    const { rows, state } = await lockJobCartons(tx, producerId, request.job, now)
    if (state.changes.length > 0) throw invalid(changeMessage(state))
    const scanned = rows.find(row => row.id === request.cartonId)
    if (scanned?.status === 'terkirim') throw invalid('Kardus ini sudah terkirim.')
    const label = scanned?.status === 'selesai' ? request.label : null
    const carton = scanned && !label ? scanned : pickFrom(state, rows, ctx.userId)
    const heldByOther = carton.status === 'packing' && carton.packingBy !== null && carton.packingBy !== ctx.userId
    if (heldByOther && carton.packingSeenAt && lockHeld(carton.packingSeenAt, now)) throw invalid(`Kardus ini sedang dikerjakan ${await userName(tx, carton.packingBy)} di ${carton.packingStation}.`)
    if (heldByOther) {
      await recordAudit(
        tx,
        meta,
        { action: 'packing.taken_over', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'carton', targetId: carton.id, after: { code: carton.code, from: await userName(tx, carton.packingBy), to: ctx.name } },
        now,
      )
    }
    const openId = newId()
    const opened = { status: 'packing', packingBy: ctx.userId, packingStation: station, packingOpenId: openId, packingOpenedAt: now, packingSeenAt: now, packingLabel: label } as const
    await tx.update(cartons).set(opened).where(eq(cartons.id, carton.id))
    const updated = rows.map(row => (row.id === carton.id ? { ...row, ...opened } : row))
    return { openId, carton: await packingCartonOf(tx, state, { ...carton, ...opened }, updated) }
  })
}

export const touchCarton = async (ctx: AuthContext, cartonId: string, openId: string, now = new Date()): Promise<void> => {
  requirePacker(ctx)
  const [result] = await db()
    .update(cartons)
    .set({ packingSeenAt: now })
    .where(and(eq(cartons.id, cartonId), eq(cartons.status, 'packing'), eq(cartons.packingBy, ctx.userId), eq(cartons.packingOpenId, openId)))
  if (result.affectedRows === 0) throw notHolding()
}

type Held = { carton: CartonRow; state: PoState; bn: string; qty: number }

const heldTarget = async (producerId: string, cartonId: string): Promise<Target> => {
  const [found] = await db()
    .select({ cartonId: cartons.id, jobId: cartons.jobId, number: productionJobs.number })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(and(eq(cartons.id, cartonId), producerJobs(producerId)))
  if (!found) throw notHolding()
  return found
}

const holds = (carton: CartonRow, ctx: AuthContext, openId: string): boolean => carton.status === 'packing' && carton.packingBy === ctx.userId && carton.packingOpenId === openId

const withHeldCarton = async <T>(ctx: AuthContext, cartonId: string, openId: string, now: Date, work: (tx: Executor, held: Held) => Promise<T>): Promise<T> => {
  const { producerId } = requirePacker(ctx)
  const target = await heldTarget(producerId, cartonId)
  return db().transaction(async tx => {
    const { carton, state } = await lockCarton(tx, producerId, target, now)
    if (!holds(carton, ctx, openId)) throw notHolding()
    await tx.update(cartons).set({ packingSeenAt: now }).where(eq(cartons.id, carton.id))
    const bn = state.job?.lots.find(lot => carton.index >= lot.from && carton.index <= lot.to)?.bn
    if (!bn) throw invalid('PO belum disiapkan admin.')
    return work(tx, { carton, state, bn, qty: pcsInCarton(state.row.qty, state.row.perBox ?? 1, carton.index) })
  })
}

const auditPacking = (tx: Executor, ctx: AuthContext, meta: RequestMeta, now: Date, action: 'packing.hold_reported' | 'packing.cancelled' | 'packing.closed' | 'packing.retargeted', cartonId: string, after: Record<string, unknown>) =>
  recordAudit(tx, meta, { action, outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'carton', targetId: cartonId, after }, now)

export const reportHold = async (ctx: AuthContext, cartonId: string, openId: string, input: { qty: number; reason: string }, meta: RequestMeta, now = new Date()): Promise<{ message: string }> => {
  return withHeldCarton(ctx, cartonId, openId, now, async (tx, { carton, bn, state }) => {
    const problem = holdProblem(input.qty, input.reason, state.row.qty)
    if (problem) throw invalid(problem)
    const reason = input.reason.trim()
    await tx.insert(packingHolds).values({ id: newId(), jobId: carton.jobId, bn, qty: input.qty, reason, by: ctx.userId, at: now })
    await auditPacking(tx, ctx, meta, now, 'packing.hold_reported', carton.id, { code: carton.code, bn, qty: input.qty, reason })
    return { message: `Hold ${input.qty} pcs BN ${bn} dilaporkan ke Admin. Pisahkan, jangan masuk kardus.` }
  })
}

const RELEASED = { packingBy: null, packingStation: null, packingOpenId: null, packingOpenedAt: null, packingSeenAt: null, packingLabel: null } as const

export const cancelPacking = async (ctx: AuthContext, cartonId: string, openId: string, input: { scanned: number; lack: boolean }, meta: RequestMeta, now = new Date()): Promise<void> => {
  await withHeldCarton(ctx, cartonId, openId, now, async (tx, { carton, qty }) => {
    await tx.update(cartons).set({ status: 'siap', ...RELEASED }).where(eq(cartons.id, carton.id))
    const lack = input.lack && input.scanned < qty
    if (lack) await tx.insert(cartonLacks).values({ id: newId(), cartonId: carton.id, qty, scanned: input.scanned, by: ctx.userId, at: now })
    await auditPacking(tx, ctx, meta, now, 'packing.cancelled', carton.id, { code: carton.code, scanned: input.scanned, lack })
  })
}

const cartonByLabel = (rows: CartonRow[], text: string): CartonRow | undefined => {
  const barcode = cartonBarcodeKey(text)
  if (barcode) return rows.find(row => row.barcode === barcode)
  const code = dashedCartonCode(text)
  return code ? rows.find(row => row.code === code) : undefined
}

const closedLabelMessage = async (executor: Executor, producerId: string, text: string): Promise<string | null> => {
  const barcode = cartonBarcodeKey(text)
  const code = dashedCartonCode(text)
  if (!barcode && !code) return null
  const [found] = await executor
    .select({ jobId: cartons.jobId, active: productionJobs.active })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(and(producerJobs(producerId), barcode ? eq(cartons.barcode, barcode) : eq(cartons.code, code ?? '')))
    .limit(1)
  return found && !found.active ? closedJobMessage(executor, found.jobId) : null
}

export const retargetCarton = async (ctx: AuthContext, cartonId: string, input: { openId: string; labelText: string }, meta: RequestMeta, now = new Date()): Promise<{ openId: string; carton: PackingCarton }> => {
  const { producerId, station } = requirePacker(ctx)
  const target = await heldTarget(producerId, cartonId)
  return db().transaction(async tx => {
    const { rows, state } = await lockJobCartons(tx, producerId, target, now)
    const open = rows.find(row => row.id === cartonId)
    if (!open || !holds(open, ctx, input.openId)) throw notHolding()
    const physical = cartonByLabel(rows, input.labelText)
    if (!physical) throw invalid((await closedLabelMessage(tx, producerId, input.labelText)) ?? `Kode kardus ini milik PO lain. Scan kode kardus ${state.row.number}.`)
    if (physical.id === open.id) return { openId: input.openId, carton: await packingCartonOf(tx, state, open, rows) }
    const problem = retargetProblem(candidatesOf(state, rows), open.index, physical.index, pcsInCarton(state.row.qty, state.row.perBox ?? 1, open.index))
    if (problem) throw invalid(problem)
    const openId = newId()
    const opened = { status: 'packing', packingBy: ctx.userId, packingStation: station, packingOpenId: openId, packingOpenedAt: now, packingSeenAt: now, packingLabel: null } as const
    await tx.update(cartons).set({ status: 'siap', ...RELEASED }).where(eq(cartons.id, open.id))
    await tx.update(cartons).set(opened).where(eq(cartons.id, physical.id))
    await auditPacking(tx, ctx, meta, now, 'packing.retargeted', physical.id, { from: open.code, to: physical.code })
    const updated = rows.map(row => (row.id === physical.id ? { ...row, ...opened } : row.id === open.id ? { ...row, status: 'siap' as const, ...RELEASED } : row))
    return { openId, carton: await packingCartonOf(tx, state, { ...physical, ...opened }, updated) }
  })
}

const labelMatches = (carton: CartonRow, text: string): boolean => {
  const barcode = cartonBarcodeKey(text)
  const code = dashedCartonCode(text)
  if (carton.packingLabel && (barcode ?? code) === carton.packingLabel) return true
  return code ? code === carton.code : barcode !== null && barcode === carton.barcode
}

export const closeCarton = async (
  ctx: AuthContext,
  cartonId: string,
  openId: string,
  input: { scanned: number; weightGrams: number; recording: RecordingData; labelText: string; weightConfirmation: WeightConfirmation | null; wrongScans?: number; typedInputs?: number; markers?: RecordingMarker[] },
  meta: RequestMeta,
  now = new Date(),
): Promise<{ message: string }> => {
  const { producerId, station } = requirePacker(ctx)
  const target = await heldTarget(producerId, cartonId)
  return db().transaction(async tx => {
    const { carton, state } = await lockCarton(tx, producerId, target, now)
    const message = `Kardus ${carton.index} dari ${state.totals.total} tersimpan.`
    if (finished(carton.status)) {
      if (carton.recording?.id === input.recording.id) return { message }
      throw invalid(carton.status === 'terkirim' ? 'Kardus ini sudah terkirim.' : `Kardus ini sudah selesai dipacking oleh ${await userName(tx, carton.closedBy)} dan siap kirim.`)
    }
    if (!holds(carton, ctx, openId)) throw notHolding()
    if (!labelMatches(carton, input.labelText)) throw invalid((await closedLabelMessage(tx, producerId, input.labelText)) ?? CLOSE_LABEL)
    const qty = pcsInCarton(state.row.qty, state.row.perBox ?? 1, carton.index)
    if (input.scanned !== qty) throw invalid(`Isi belum lengkap: ${input.scanned} dari ${qty} pcs.`)
    if (!Number.isInteger(input.weightGrams) || input.weightGrams < 50 || input.weightGrams > 60000) throw invalid('Isi berat kardus.')
    const labelGrams = labelWeightOf(qty, state.row.perBox, (await lastPrint(tx, carton.id))?.weightGrams ?? null)
    const weight = weightCheck(input.weightGrams, labelGrams)
    const confirmed = input.weightConfirmation?.check === weight.check && input.weightConfirmation.labelGrams === labelGrams
    if (weight.check !== 'sesuai' && !confirmed) throw invalid(weight.diffGrams === null ? manualConfirmMessage(input.weightGrams) : weightMismatchMessage(weight.diffGrams))
    const problem = recordingProblem(input.recording, { code: carton.code, number: state.row.number, index: carton.index, ean13: state.row.ean13 ?? '' })
    if (problem) throw invalid(problem)
    const confirmedAt = weight.check === 'sesuai' ? null : now
    const recording: RecordingData = { ...input.recording, weight: { check: weight.check, labelGrams, diffGrams: weight.diffGrams, confirmedAt: confirmedAt?.toISOString() ?? null } }
    await tx
      .update(cartons)
      .set({
        status: 'selesai',
        closedBy: ctx.userId,
        closedStation: station,
        closedAt: now,
        weightGrams: input.weightGrams,
        weightLabelGrams: labelGrams,
        weightCheck: weight.check,
        weightConfirmedAt: confirmedAt,
        scanned: input.scanned,
        wrongScans: input.wrongScans ?? null,
        typedInputs: input.typedInputs ?? null,
        recording,
        ...RELEASED,
        packingLabel: carton.packingLabel,
      })
      .where(eq(cartons.id, carton.id))
    await tx.insert(recordings).values({
      id: recording.id,
      producerId,
      jobId: carton.jobId,
      cartonId: carton.id,
      packedBy: ctx.userId,
      station,
      startedAt: new Date(recording.startedAt),
      endedAt: new Date(recording.endedAt),
      durationMs: recording.durationMs,
      bytes: recording.bytes,
      sha256: recording.sha256,
      container: recording.container ?? 'webm',
      path: recording.path,
      audio: recording.audio,
      deviceName: recording.device.name,
      typedInputs: input.typedInputs ?? null,
      wrongScans: input.wrongScans ?? null,
      scanned: input.scanned,
      weightGrams: input.weightGrams,
      weightCheck: weight.check,
      markers: input.markers ?? [],
    })
    await auditPacking(tx, ctx, meta, now, 'packing.closed', carton.id, {
      code: carton.code,
      weightGrams: input.weightGrams,
      weightCheck: weight.check,
      labelGrams,
      diffGrams: weight.diffGrams,
      recordingId: input.recording.id,
      device: input.recording.device,
    })
    return { message }
  })
}

export const packableCount = async (ctx: AuthContext): Promise<number> => {
  if (!ctx.producer) return 0
  const [row] = await db()
    .select({ total: count() })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(and(activeJobs(ctx.producer.id), inArray(cartons.status, ['siap', 'packing'])))
  return row?.total ?? 0
}

const jakartaDayBounds = (now: Date): { start: Date; end: Date } => {
  const start = new Date(`${jakartaToday(now)}T00:00:00+07:00`)
  return { start, end: new Date(start.getTime() + 24 * 60 * 60_000) }
}

export const stationOverview = async (ctx: AuthContext, now = new Date()): Promise<StationOverview> => {
  const { producerId, station } = requirePacker(ctx)
  const columns = { number: productionJobs.number, issue: productionJobs.issue, index: cartons.index, product: purchaseOrders.product, variant: purchaseOrders.variant, qty: purchaseOrders.qty, perBox: purchaseOrders.perBox, weightGrams: cartons.weightGrams }
  const base = db()
    .select(columns)
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .innerJoin(purchaseOrders, and(eq(purchaseOrders.producerId, productionJobs.producerId), eq(purchaseOrders.number, productionJobs.number)))
  const { start, end } = jakartaDayBounds(now)
  const pendingRows = await base.where(and(activeJobs(producerId), eq(cartons.status, 'siap'))).orderBy(asc(cartons.code))
  const doneRows = await db()
    .select(columns)
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .innerJoin(purchaseOrders, and(eq(purchaseOrders.producerId, productionJobs.producerId), eq(purchaseOrders.number, productionJobs.number)))
    .where(and(activeJobs(producerId), inArray(cartons.status, ['selesai', 'terkirim']), gte(cartons.closedAt, start), lt(cartons.closedAt, end)))
    .orderBy(desc(cartons.closedAt))
  const shape = (row: (typeof pendingRows)[number]) => ({ number: row.number, issue: row.issue, index: row.index, total: row.perBox ? cartonTotals(row.qty, row.perBox).total : 0, product: row.product, variant: row.variant })
  return {
    station,
    doneToday: doneRows.map(row => ({ ...shape(row), weightGrams: row.weightGrams ?? 0 })),
    pending: pendingRows.slice(0, PENDING_LIMIT).map(shape),
    pendingTotal: pendingRows.length,
  }
}

export const unpackCarton = async (ctx: AuthContext, cartonId: string, input: { reason: string; packedAt: string }, meta: RequestMeta, now = new Date()): Promise<PoDetail> => {
  if (ctx.role !== 'admin' || !ctx.producer) throw new AppError('FORBIDDEN', { message: 'Pembatalan hanya dapat dilakukan Admin produsen terkait.' })
  requireFreshPassword(ctx, now)
  const reason = input.reason.trim()
  if (reason.length < 3) throw invalid('Isi alasan pembatalan.')
  const target = await heldTarget(ctx.producer.id, cartonId).catch(() => {
    throw new AppError('FORBIDDEN', { message: 'Pembatalan hanya dapat dilakukan Admin produsen terkait.' })
  })
  const poId = await db().transaction(async tx => {
    const { carton, state } = await lockCarton(tx, ctx.producer?.id ?? '', target, now)
    if (carton.status !== 'selesai') throw invalid('Hanya kardus Selesai packing yang dapat dibatalkan.')
    if (carton.shipmentId) throw invalid('Kardus ini sudah Siap jalan (ada di surat jalan tercetak). Batalkan surat jalannya dulu.')
    if (carton.closedAt?.toISOString() !== input.packedAt) throw invalid('Rekaman packing telah berubah. Periksa kembali kardus ini.')
    const cancellationId = newId()
    await tx.insert(packingCancellations).values({ id: cancellationId, cartonId: carton.id, cancelledBy: ctx.userId, cancelledAt: now, reason, recording: carton.recording })
    if (carton.recording) await tx.update(recordings).set({ cancellationId }).where(eq(recordings.id, carton.recording.id))
    await tx
      .update(cartons)
      .set({ status: 'siap', ...RELEASED, closedBy: null, closedStation: null, closedAt: null, weightGrams: null, weightLabelGrams: null, weightCheck: null, weightConfirmedAt: null, scanned: null, wrongScans: null, typedInputs: null, recording: null })
      .where(eq(cartons.id, carton.id))
    await recordAudit(
      tx,
      meta,
      { action: 'packing.unpacked', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'carton', targetId: carton.id, reason, after: { code: carton.code, number: state.row.number } },
      now,
    )
    return state.row.id
  })
  return purchaseOrderDetail(ctx, poId, now)
}
