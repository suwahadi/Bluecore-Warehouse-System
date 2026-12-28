import { and, asc, eq, inArray, isNotNull, ne } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import type { BatchSize, SheetKind } from '@/domain/po/batch-sheet'
import type { LabelRun } from '@/domain/po/label-run'
import { deleteBlocker, rejectBlocker } from '@/domain/po/closure'
import { labelYearOf, numberKeyOf } from '@/domain/po/number'
import { reprintLeft, sortReprints, type ReprintPermit, type ReprintView } from '@/domain/po/reprint'
import { cartonTotals, pcsInCarton } from '@/domain/po/cartons'
import { heldTotal, packingNotes, type HoldNote, type LackNote } from '@/domain/packing/notes'
import type { WeightCheckKind } from '@/domain/packing/weight'
import type { CartonStatusKey } from '@/domain/packing/next-carton'
import type { Lot, PeerLot } from '@/domain/po/lots'
import { checkOrderInput, checkRejectInput, REASON_TOO_SHORT, reviewRows, suggestNumber, type OrderFormContext, type PoInput, type ProductOption, type RejectInput } from '@/domain/po/order-form'
import { cartonStatusLabel, internalStatus, isLate, poChanges, shownStatus, type CartonStatusLabel, type InternalStatus, type JobSnapshot, type ShownStatus } from '@/domain/po/status'
import { isRawMaterial } from '@/domain/sources/master-po'
import type { StoredOrder } from '@/domain/sources/types'
import { orderKey } from '@/domain/sources/versions'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { batchLabelPrints, cartonLacks, cartonPrints, cartons, packingCancellations, packingHolds, producers, productionJobs, products, purchaseOrders, reprintRequests, shipments, users } from '../db/schema'
import { requireStepUp } from '../guards'
import type { AuthContext } from '../sessions'
import { closeIssue, closuresByKey, deletedJobMatches, type ClosureSummary } from './closure-service'
import { activateMasterPo, activeMasterPoOrders, derivedOrdersWith, lockActive } from './data-source-service'
import { cartonBarcodeAt, cartonCodeAt, labelRunFor, requireFreeBatch, type LabelSubject } from './label-run-service'

export const PO_LIST_LIMIT = 5000

export type PoListItem = {
  id: string
  producer: { id: string; code: string; name: string }
  no: number
  number: string
  issue: number
  origin: 'file' | 'aplikasi'
  planned: string
  issued: string
  deadline: string
  product: string
  variant: string
  code: string | null
  sku: string
  ean13: string | null
  qty: number
  perBox: number | null
  box: string | null
  cartons: { full: number; rest: number; total: number }
  cartonsDone: number
  cartonsLeft: number
  status: ShownStatus
  notes: string[]
  late: boolean
  producing: boolean
  reprintOk: boolean
}

export type CartonRow = {
  id: string | null
  index: number
  code: string | null
  barcode: string | null
  qty: number
  bn: string | null
  print: { by: string; count: number; reason: string | null; at: string } | null
  status: CartonStatusLabel | null
  shipment: string | null
  packing: CartonPacking | null
  cancellations: Array<{ at: string; by: string; reason: string }>
}

export type CartonPacking = {
  by: string
  done: boolean
  weightGrams: number | null
  at: string | null
  weightCheck: WeightCheckKind | null
  labelGrams: number | null
  diffGrams: number | null
  confirmedAt: string | null
}

export type PoDetail = PoListItem & {
  manufacturerNo: number | null
  cartonWeightGrams: number | null
  job: { lots: Lot[]; cartons: CartonRow[] } | null
  peerLots: PeerLot[]
  numbers: { asked: number; packed: number; held: number; left: number }
  changes: string[]
  problems: string[]
  lockState: 'none' | 'prepared' | 'printed'
  sticker: { producerLabel: string }
  packingNotes: string[]
  batchLabels: BatchLabelPrint[]
  reprints: Array<ReprintView & { left: number[] }>
}

type PrintRecord = { cartonId: string; runId: string; printedAt: Date; by: string; reason: string | null }

export type CartonRecord = { id: string; index: number; code: string; barcode: string | null; status: CartonStatusKey; station: string | null; shipmentId: string | null; shipmentNumber: string | null; prints: PrintRecord[]; packing: CartonPacking | null; cancellations: Array<{ at: string; by: string; reason: string }> }

export type BatchLabelPrint = { at: string; by: string; size: BatchSize; sheet: SheetKind }

export type ReprintRecord = Omit<ReprintView, 'poId' | 'number' | 'producer'> & { left: number[] }

export type PoJob = { id: string; snapshot: JobSnapshot; lots: Lot[]; version: number; issue: number; run: LabelRun | null; cartons: CartonRecord[]; holds: HoldNote[]; lacks: LackNote[]; batchLabels: BatchLabelPrint[]; reprints: ReprintRecord[] }

export type PoProducer = { id: string; code: string; name: string; labelName: string | null; manufacturerNo: number | null }

export type PoState = {
  row: typeof purchaseOrders.$inferSelect
  producer: PoProducer
  job: PoJob | null
  current: JobSnapshot
  totals: { full: number; rest: number; total: number }
  problems: string[]
  changes: string[]
  printed: number
  internal: InternalStatus
  item: Omit<PoListItem, 'reprintOk'>
}

export const jakartaToday = (now: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

export const reprintPermitOf = (row: typeof reprintRequests.$inferSelect): ReprintPermit => {
  const requested = row.cartonIndexes ?? (row.cartonIndex === null ? [] : [row.cartonIndex])
  return { cartons: requested, used: row.usedIndexes ?? (row.status === 'dipakai' ? requested : []), pending: row.pendingIndexes ?? [] }
}

const reprintRecordOf = (row: typeof reprintRequests.$inferSelect, nameOf: (id: string | null) => string, shipped: ReadonlySet<number>): ReprintRecord => ({
  id: row.id,
  kind: row.kind,
  label: row.label,
  ...reprintPermitOf(row),
  left: reprintLeft(reprintPermitOf(row), shipped),
  reason: row.reason,
  by: nameOf(row.requestedBy),
  at: row.requestedAt.toISOString(),
  status: row.status,
  decidedBy: row.decidedBy ? nameOf(row.decidedBy) : null,
  decidedAt: row.decidedAt?.toISOString() ?? null,
  note: row.decisionNote,
  shipmentId: row.shipmentId,
  version: row.version,
})

const printable = (record: ReprintRecord): boolean => {
  if (record.kind !== 'label') return record.status === 'disetujui'
  return (record.status === 'disetujui' || record.status === 'sebagian') && (record.left.length > 0 || record.pending.length > 0)
}

export const listItemFor = (ctx: AuthContext, state: PoState): PoListItem => ({ ...state.item, reprintOk: ctx.role === 'admin' && (state.job?.reprints ?? []).some(printable) })

export type PoScope = { producerId: string; number?: string }

export const loadPoState = async (executor: Executor, now: Date, scope?: PoScope): Promise<PoState[]> => {
  const rows = await executor
    .select()
    .from(purchaseOrders)
    .where(scope ? and(eq(purchaseOrders.producerId, scope.producerId), scope.number === undefined ? undefined : eq(purchaseOrders.number, scope.number)) : undefined)
    .orderBy(asc(purchaseOrders.position))
  const producerRows: PoProducer[] = await executor
    .select({ id: producers.id, code: producers.code, name: producers.name, labelName: producers.labelName, manufacturerNo: producers.manufacturerNo })
    .from(producers)
  const jobRows = await executor
    .select()
    .from(productionJobs)
    .where(and(eq(productionJobs.active, true), scope ? eq(productionJobs.producerId, scope.producerId) : undefined, scope?.number === undefined ? undefined : eq(productionJobs.number, scope.number)))
  const jobIds = jobRows.map(job => job.id)
  const cartonRows = await executor.select().from(cartons).where(scope ? inArray(cartons.jobId, jobIds) : undefined)
  const cartonIds = cartonRows.map(carton => carton.id)
  const printRows = await executor
    .select({ cartonId: cartonPrints.cartonId, runId: cartonPrints.runId, printedAt: cartonPrints.printedAt, by: users.name, reason: cartonPrints.reason })
    .from(cartonPrints)
    .innerJoin(users, eq(users.id, cartonPrints.printedBy))
    .where(scope ? inArray(cartonPrints.cartonId, cartonIds) : undefined)
    .orderBy(asc(cartonPrints.printedAt), asc(cartonPrints.id))

  const names = new Map((await executor.select({ id: users.id, name: users.name }).from(users)).map(user => [user.id, user.name]))
  const nameOf = (id: string | null): string => (id ? (names.get(id) ?? '') : '')
  const reprintsByJob = Map.groupBy(await executor.select().from(reprintRequests).where(and(scope ? inArray(reprintRequests.jobId, jobIds) : undefined, ne(reprintRequests.kind, 'sj'))), row => row.jobId)
  const shipmentIds = [...new Set(cartonRows.flatMap(carton => (carton.shipmentId ? [carton.shipmentId] : [])))]
  const shipmentNumbers = new Map(
    (shipmentIds.length > 0 ? await executor.select({ id: shipments.id, number: shipments.number }).from(shipments).where(inArray(shipments.id, shipmentIds)) : []).map(row => [row.id, row.number]),
  )
  const cancellationsByCarton = Map.groupBy(
    await executor.select().from(packingCancellations).where(scope ? inArray(packingCancellations.cartonId, cartonIds) : undefined).orderBy(asc(packingCancellations.cancelledAt)),
    row => row.cartonId,
  )
  const batchesByJob = Map.groupBy(
    await executor.select().from(batchLabelPrints).where(scope ? inArray(batchLabelPrints.jobId, jobIds) : undefined).orderBy(asc(batchLabelPrints.printedAt), asc(batchLabelPrints.id)),
    row => row.jobId,
  )
  const holdsByJob = Map.groupBy(await executor.select().from(packingHolds).where(scope ? inArray(packingHolds.jobId, jobIds) : undefined).orderBy(asc(packingHolds.at)), row => row.jobId)
  const lacksByCarton = Map.groupBy(await executor.select().from(cartonLacks).where(scope ? inArray(cartonLacks.cartonId, cartonIds) : undefined).orderBy(asc(cartonLacks.at)), row => row.cartonId)
  const packingOf = (carton: (typeof cartonRows)[number]): CartonPacking | null => {
    if (carton.status === 'packing' && carton.packingBy) return { by: nameOf(carton.packingBy), done: false, weightGrams: null, at: null, weightCheck: null, labelGrams: null, diffGrams: null, confirmedAt: null }
    if ((carton.status === 'selesai' || carton.status === 'terkirim') && carton.closedBy)
      return {
        by: nameOf(carton.closedBy),
        done: true,
        weightGrams: carton.weightGrams,
        at: carton.closedAt?.toISOString() ?? null,
        weightCheck: carton.weightCheck,
        labelGrams: carton.weightLabelGrams,
        diffGrams: carton.weightGrams !== null && carton.weightLabelGrams !== null ? carton.weightGrams - carton.weightLabelGrams : null,
        confirmedAt: carton.weightConfirmedAt?.toISOString() ?? null,
      }
    return null
  }
  const printsByCarton = Map.groupBy(printRows, print => print.cartonId)
  const cartonsByJob = Map.groupBy(
    cartonRows.map(carton => ({ id: carton.id, jobId: carton.jobId, index: carton.index, code: carton.code, barcode: carton.barcode, status: carton.status, station: carton.packingStation, shipmentId: carton.shipmentId, shipmentNumber: carton.shipmentId ? (shipmentNumbers.get(carton.shipmentId) ?? null) : null, prints: printsByCarton.get(carton.id) ?? [], packing: packingOf(carton), cancellations: (cancellationsByCarton.get(carton.id) ?? []).map(row => ({ at: row.cancelledAt.toISOString(), by: nameOf(row.cancelledBy), reason: row.reason })) })),
    carton => carton.jobId,
  )
  const lacksOf = (jobCartons: CartonRecord[]): LackNote[] =>
    jobCartons.flatMap(carton => {
      const last = lacksByCarton.get(carton.id)?.at(-1)
      return last && (carton.status === 'siap' || carton.status === 'packing') ? [{ index: carton.index, qty: last.qty, scanned: last.scanned, by: nameOf(last.by) }] : []
    })
  const jobs = new Map(
    jobRows.map(job => {
      const jobCartons = (cartonsByJob.get(job.id) ?? []).sort((a, b) => a.index - b.index)
      const shipped = new Set(jobCartons.filter(carton => carton.status === 'terkirim').map(carton => carton.index))
      return [
        orderKey(job),
        {
          id: job.id,
          snapshot: job.snapshot,
          lots: job.lots,
          version: job.version,
          issue: job.issue,
          run: job.labelYear !== null && job.labelBatch !== null ? { year: job.labelYear, batch: job.labelBatch, suffix: job.labelSuffix ?? 1 } : null,
          cartons: jobCartons,
          holds: (holdsByJob.get(job.id) ?? []).map(row => ({ bn: row.bn, qty: row.qty, reason: row.reason, by: nameOf(row.by) })),
          batchLabels: (batchesByJob.get(job.id) ?? []).map(row => ({ at: row.printedAt.toISOString(), by: nameOf(row.printedBy), size: row.size, sheet: row.sheet })),
          reprints: (reprintsByJob.get(job.id) ?? []).map(row => reprintRecordOf(row, nameOf, shipped)),
          lacks: lacksOf(jobCartons),
        },
      ]
    }),
  )
  const producerById = new Map(producerRows.map(producer => [producer.id, producer]))
  const today = jakartaToday(now)

  return rows.flatMap(row => {
    const producer = producerById.get(row.producerId)
    if (!producer) return []
    const key = orderKey(row)
    const job = jobs.get(key) ?? null
    const current: JobSnapshot = { number: row.number, product: row.product, variant: row.variant, ean13: row.ean13, code: row.productCode, qty: row.qty, issued: row.issued, perBox: row.perBox, box: row.box }
    const totals = row.perBox ? cartonTotals(row.qty, row.perBox) : { full: 0, rest: 0, total: 0 }
    const problems = [...row.issues]
    const changes = job ? poChanges(job.snapshot, current) : []
    const statuses = job?.cartons.map(carton => carton.status) ?? []
    const done = statuses.filter(status => status === 'selesai' || status === 'terkirim').length
    const printed = job?.cartons.filter(carton => carton.prints.length > 0).length ?? 0
    const internal = internalStatus({
      hasJob: job !== null,
      problems: problems.length,
      changed: changes.length > 0,
      total: totals.total,
      shipped: statuses.filter(status => status === 'terkirim').length,
      done,
      packing: statuses.filter(status => status === 'packing').length,
      picked: 0,
      printed,
      batchPrinted: (job?.batchLabels.length ?? 0) > 0,
      onShipment: job?.cartons.filter(carton => carton.status === 'selesai' && carton.shipmentId).length ?? 0,
    })
    const notes = [...new Set([...problems, ...(changes.length ? [`PO berubah di Bluecore: ${changes.join(', ')}. Simpan ulang tanggal produksi supaya memakai data baru.`] : [])]), ...(job ? packingNotes(job) : [])]
    const item: Omit<PoListItem, 'reprintOk'> = {
      id: row.id,
      producer: { id: producer.id, code: producer.code, name: producer.name },
      no: row.no,
      number: row.number,
      issue: row.issue,
      origin: row.origin,
      planned: row.planned,
      issued: row.issued,
      deadline: row.deadline,
      product: row.product,
      variant: row.variant,
      code: row.productCode,
      sku: row.sku,
      ean13: row.ean13,
      qty: row.qty,
      perBox: row.perBox,
      box: row.box,
      cartons: totals,
      cartonsDone: done,
      cartonsLeft: Math.max(0, totals.total - done),
      status: shownStatus(internal, row.deadline, today),
      notes,
      late: isLate(row.deadline, internal, today),
      producing: internal === 'Berjalan',
    }
    return [{ row, producer, job, current, totals, problems, changes, printed, internal, item }]
  })
}

const visibleTo = (ctx: AuthContext, state: PoState): boolean => ctx.role === 'superadmin' || state.producer.id === ctx.producer?.id

export const listPurchaseOrders = async (ctx: AuthContext, now = new Date()): Promise<PoListItem[]> => {
  const scope = ctx.role !== 'superadmin' && ctx.producer ? { producerId: ctx.producer.id } : undefined
  const states = (await loadPoState(db(), now, scope)).filter(state => visibleTo(ctx, state))
  if (states.length > PO_LIST_LIMIT) throw new AppError('VALIDATION_FAILED', { message: 'Data PO terlalu banyak untuk satu halaman. Hubungi Superadmin.' })
  return states.map(state => listItemFor(ctx, state))
}

export const labelSubjectOf = (state: PoState, job: PoJob): LabelSubject => ({
  jobId: job.id,
  producer: state.producer,
  number: state.row.number,
  issued: state.row.issued,
  issue: job.issue,
  lots: job.lots.length,
  total: state.totals.total,
  run: job.run,
})

type PlannedLabels = (index: number) => { code: string | null; barcode: string | null }

const textOrNull = (work: () => string): string | null => {
  try {
    return work()
  } catch {
    return null
  }
}

const runOrNull = async (executor: Executor, subject: LabelSubject): Promise<LabelRun | null> => {
  try {
    return (await labelRunFor(executor, subject)).run
  } catch (error) {
    if (error instanceof AppError) return null
    throw error
  }
}

const plannedLabels = async (executor: Executor, state: PoState): Promise<PlannedLabels> => {
  const job = state.job
  const year = labelYearOf(state.row.number, state.row.issued)
  if (!job || year === null) return () => ({ code: null, barcode: null })
  const subject = labelSubjectOf(state, job)
  const run = await runOrNull(executor, subject)
  return index => ({
    code: textOrNull(() => cartonCodeAt(subject, run ?? { year, batch: 1, suffix: job.issue }, index)),
    barcode:
      run &&
      textOrNull(() =>
        cartonBarcodeAt(
          subject,
          run,
          index,
          job.lots.findIndex(lot => index >= lot.from && index <= lot.to),
        ),
      ),
  })
}

const cartonRowsOf = (state: PoState, planned: PlannedLabels): CartonRow[] => {
  const job = state.job
  if (!job || !state.row.perBox) return []
  const perBox = state.row.perBox
  return Array.from({ length: state.totals.total }, (_, offset) => {
    const index = offset + 1
    const record = job.cartons.find(carton => carton.index === index)
    const last = record?.prints.at(-1)
    const labels = record ?? planned(index)
    return {
      id: record?.id ?? null,
      index,
      code: labels.code,
      barcode: labels.barcode,
      qty: pcsInCarton(state.row.qty, perBox, index),
      bn: job.lots.find(lot => index >= lot.from && index <= lot.to)?.bn ?? null,
      print: last ? { by: last.by, count: record?.prints.length ?? 0, reason: last.reason, at: last.printedAt.toISOString() } : null,
      status: record ? cartonStatusLabel(record.status, record.shipmentId) : null,
      shipment: record?.shipmentNumber ?? null,
      packing: record?.packing ?? null,
      cancellations: record?.cancellations ?? [],
    }
  })
}

const detailOf = (ctx: AuthContext, state: PoState, all: PoState[], planned: PlannedLabels): PoDetail => {
  const packed = (state.job?.cartons ?? []).filter(carton => carton.status === 'selesai' || carton.status === 'terkirim').reduce((sum, carton) => sum + (state.row.perBox ? pcsInCarton(state.row.qty, state.row.perBox, carton.index) : 0), 0)
  const peerLots = all
    .filter(other => other !== state && other.producer.id === state.producer.id && other.job)
    .flatMap(other => (other.job?.lots ?? []).flatMap(lot => (other.job?.snapshot.ean13 && other.job.snapshot.code ? [{ ean13: other.job.snapshot.ean13, code: other.job.snapshot.code, producedOn: lot.producedOn, seq: lot.seq }] : [])))
  return {
    ...listItemFor(ctx, state),
    manufacturerNo: state.producer.manufacturerNo,
    cartonWeightGrams: state.row.cartonWeightGrams,
    job: state.job ? { lots: state.job.lots, cartons: cartonRowsOf(state, planned) } : null,
    peerLots,
    numbers: { asked: state.row.qty, packed, held: state.job ? heldTotal(state.job) : 0, left: state.row.qty - packed },
    changes: state.changes,
    problems: state.problems,
    lockState: state.job ? (state.printed > 0 ? 'printed' : 'prepared') : 'none',
    sticker: { producerLabel: state.producer.labelName ?? state.producer.name.toUpperCase() },
    packingNotes: state.job ? packingNotes(state.job) : [],
    batchLabels: state.job?.batchLabels ?? [],
    reprints: sortReprints(
      (state.job?.reprints ?? []).map(record => ({ ...record, poId: state.row.id, number: state.row.number, producer: state.producer.name })),
      ctx.role === 'superadmin' ? 'superadmin' : 'admin',
    ),
  }
}

export const findVisible = (ctx: AuthContext, states: PoState[], id: string): PoState => {
  const state = states.find(candidate => candidate.row.id === id)
  if (!state || !visibleTo(ctx, state)) throw new AppError('NOT_FOUND')
  return state
}

export const requireCurrentIssue = (current: number, seen: number | undefined): void => {
  if (seen !== undefined && seen !== current) throw new AppError('VALIDATION_FAILED', { message: 'PO ini baru di-reject. Tutup, lalu buka lagi.' })
}

export const purchaseOrderDetail = async (ctx: AuthContext, id: string, now = new Date()): Promise<PoDetail> => {
  const [po] = await db().select({ producerId: purchaseOrders.producerId }).from(purchaseOrders).where(eq(purchaseOrders.id, id))
  const states = po ? await loadPoState(db(), now, { producerId: po.producerId }) : []
  const state = findVisible(ctx, states, id)
  return detailOf(ctx, state, states, await plannedLabels(db(), state))
}

const CREATE_WARNING = 'PO ini belum ada di file Master PO. Tambahkan juga ke file supaya catatan Bluecore sama. Impor berikutnya tidak menghapusnya.'

const requireManager = (ctx: AuthContext): void => {
  if (!ctx.permissions.includes('purchase.manage')) throw new AppError('FORBIDDEN')
}

const disabledReasonOf = (row: { name: string; size: string; code: string | null; perBox: number | null }): string | null => {
  if (isRawMaterial(row.name)) return 'Bahan baku tidak masuk alur kardus.'
  if (row.code === null) return `Kode produk ${row.name} ${row.size} belum ada di daftar Kode Produk.`
  if (row.perBox === null) return `Isi per kardus ${row.name} ${row.size} belum ada di Standar Kardus 03B.`
  return null
}

const productOptions = async (executor: Executor): Promise<ProductOption[]> => {
  const rows = await executor
    .select({ ean13: products.ean13, code: products.code, name: products.name, size: products.size, perBox: products.perBox, box: products.box })
    .from(products)
    .orderBy(asc(products.name), asc(products.size))
  return rows.map(row => ({
    ean13: row.ean13,
    label: `${row.name} ${row.size} · ${row.ean13}${row.perBox ? ` (isi kardus ${row.perBox} · ${row.box})` : ' (isi kardus belum ada di 03B)'}`,
    name: row.name,
    size: row.size,
    code: row.code,
    perBox: row.perBox,
    box: row.box,
    disabledReason: disabledReasonOf(row),
  }))
}

const activeProducers = async (executor: Executor) =>
  executor
    .select({ id: producers.id, code: producers.code, name: producers.name })
    .from(producers)
    .where(eq(producers.status, 'active'))
    .orderBy(asc(producers.name))

export const purchaseOrderFormOptions = async (ctx: AuthContext, now = new Date()) => {
  requireManager(ctx)
  const producerList = await activeProducers(db())
  const orders = await activeMasterPoOrders(db())
  const deleted = [...(await closuresByKey(db())).values()].flatMap(closure => closure.deleted ?? [])
  const deletedNumbers = (producerId: string): string[] => deleted.filter(closure => closure.producerId === producerId).map(closure => closure.number)
  const year = Number(jakartaToday(now).slice(0, 4))
  return {
    producers: producerList,
    products: await productOptions(db()),
    suggestions: Object.fromEntries(producerList.map(producer => [producer.id, suggestNumber(orders, producer, year, deletedNumbers(producer.id))])),
  }
}

type FormSetup = { stored: StoredOrder[]; options: ProductOption[]; context: OrderFormContext; producerName: string; edit: PoState | null; closures: ReadonlyMap<string, ClosureSummary> }

const formSetup = async (executor: Executor, producerId: string, editId: string | null, now: Date): Promise<FormSetup> => {
  const states = await loadPoState(executor, now)
  const stored = await activeMasterPoOrders(executor)
  const options = await productOptions(executor)
  const closures = await closuresByKey(executor)
  const edit = editId ? (states.find(state => state.row.id === editId) ?? null) : null
  if (editId && !edit) throw new AppError('NOT_FOUND')
  const producerList = await activeProducers(executor)
  const producer = producerList.find(item => item.id === (edit ? edit.row.producerId : producerId)) ?? null
  const storedEdit = edit ? stored.find(order => orderKey(order) === orderKey(edit.row)) : undefined
  if (edit && !storedEdit) throw new AppError('NOT_FOUND')
  const editOrder = storedEdit && edit ? { ...storedEdit, ean13: storedEdit.ean13 ?? edit.row.ean13 } : undefined
  const context: OrderFormContext = {
    producer: producer ? { id: producer.id, code: producer.code, name: producer.name } : null,
    existing: states
      .filter(state => state !== edit)
      .map(state => ({ key: orderKey(state.row), producerId: state.row.producerId, number: state.row.number, issued: state.row.issued, no: state.row.no })),
    edit:
      edit && editOrder
        ? {
            order: editOrder,
            lock: edit.job ? (edit.printed > 0 ? 'printed' : 'prepared') : 'none',
          }
        : null,
    products: options,
    closures,
  }
  return { stored, options, context, producerName: producer?.name ?? '', edit, closures }
}

const checked = (setup: FormSetup, input: PoInput) => {
  const result = checkOrderInput(input, setup.context)
  const product = setup.options.find(option => option.ean13 === input.ean13)
  return {
    ...result,
    warnings: setup.edit ? result.warnings : [...result.warnings, CREATE_WARNING],
    rows: result.order && product ? reviewRows(result.order, setup.producerName, product) : [],
  }
}

const ORPHAN_LOTS_WARNING = 'Tanggal produksi lama untuk nomor ini (dari PO yang dihapus) tidak dipakai. Admin produsen mengisi ulang BN dan ED.'

const orphanJob = async (executor: Executor, producerId: string, number: string) => {
  const [job] = await executor
    .select({ id: productionJobs.id })
    .from(productionJobs)
    .where(and(eq(productionJobs.producerId, producerId), eq(productionJobs.number, number), eq(productionJobs.active, true)))
  if (!job) return null
  const [printed] = await executor.select({ id: cartons.id }).from(cartons).where(eq(cartons.jobId, job.id)).limit(1)
  return printed ? null : job
}

const orphanLots = async (executor: Executor, producerId: string, number: string): Promise<boolean> => (await orphanJob(executor, producerId, number)) !== null

const discardOrphanLots = async (executor: Executor, producerId: string, number: string): Promise<void> => {
  const job = await orphanJob(executor, producerId, number)
  if (!job) return
  await executor.delete(batchLabelPrints).where(eq(batchLabelPrints.jobId, job.id))
  await executor.delete(reprintRequests).where(eq(reprintRequests.jobId, job.id))
  await executor.delete(productionJobs).where(eq(productionJobs.id, job.id))
}

const REVIVED_WARNING = 'PO ini pernah dihapus. Tanggal produksi, label, dan kardusnya dipakai lagi karena datanya masih sama.'
const RESTARTED_WARNING = 'PO ini pernah dihapus dengan data berbeda. PO dimulai kosong dan label lamanya tetap ditolak.'

const reuseWarnings = async (executor: Executor, setup: FormSetup, order: StoredOrder): Promise<string[]> => {
  const deleted = setup.closures.get(numberKeyOf(order))?.deleted
  if (!deleted) return []
  const derived = (await derivedOrdersWith(executor, [...setup.stored, order])).find(candidate => numberKeyOf(candidate) === numberKeyOf(order))
  const matches = derived ? await deletedJobMatches(executor, deleted, derived) : null
  if (matches === null) return []
  return [matches ? REVIVED_WARNING : RESTARTED_WARNING]
}

export const checkPurchaseOrder = async (ctx: AuthContext, input: PoInput, editId: string | null, now = new Date()): Promise<{ problems: string[]; warnings: string[]; rows: Array<[string, string]> }> => {
  requireManager(ctx)
  const setup = await formSetup(db(), input.producerId, editId, now)
  const { problems, warnings, rows, order } = checked(setup, input)
  if (editId !== null) return { problems, warnings, rows }
  const reuse = order ? await reuseWarnings(db(), setup, order) : []
  const orphan = (await orphanLots(db(), input.producerId, input.number.trim())) ? [ORPHAN_LOTS_WARNING] : []
  return { problems, warnings: [...warnings, ...reuse, ...orphan], rows }
}

const savedOrder = (setup: FormSetup, input: PoInput): StoredOrder => {
  const result = checked(setup, input)
  const [problem] = result.problems
  if (problem || !result.order) throw new AppError('VALIDATION_FAILED', { message: problem ?? 'Belum bisa disimpan.' })
  return result.order
}

type PoAuditEntry = { action: 'po.created' | 'po.updated' | 'po.deleted'; number: string; reason: string | null; version: { n: number; summary: string } }

const auditPo = async (executor: Executor, ctx: AuthContext, meta: RequestMeta, now: Date, entry: PoAuditEntry) =>
  recordAudit(
    executor,
    meta,
    {
      action: entry.action,
      outcome: 'success',
      actorUserId: ctx.userId,
      actorSessionId: ctx.sessionId,
      targetType: 'purchase_order',
      targetId: entry.number.slice(0, 64),
      reason: entry.reason ?? undefined,
      after: { number: entry.number, n: entry.version.n, summary: entry.version.summary },
    },
    now,
  )

const listItemByKey = async (ctx: AuthContext, key: string, now: Date): Promise<PoListItem> => {
  const state = (await loadPoState(db(), now)).find(candidate => orderKey(candidate.row) === key)
  if (!state) throw new AppError('NOT_FOUND')
  return listItemFor(ctx, state)
}

export const createPurchaseOrder = async (ctx: AuthContext, input: PoInput, note: string | null, meta: RequestMeta, now = new Date()): Promise<PoListItem> => {
  requireManager(ctx)
  requireStepUp(ctx, now)
  const order = await db().transaction(async tx => {
    await lockActive(tx, 'po', now)
    const setup = await formSetup(tx, input.producerId, null, now)
    const created = savedOrder(setup, input)
    await discardOrphanLots(tx, created.producerId, created.number)
    const version = await activateMasterPo(tx, [...setup.stored, created], { label: `Buat ${created.number}`, note }, ctx, now)
    await auditPo(tx, ctx, meta, now, { action: 'po.created', number: created.number, reason: note, version })
    return created
  })
  return listItemByKey(ctx, orderKey(order), now)
}

export const updatePurchaseOrder = async (ctx: AuthContext, id: string, input: PoInput, reason: string, meta: RequestMeta, now = new Date()): Promise<PoListItem> => {
  requireManager(ctx)
  requireStepUp(ctx, now)
  const order = await db().transaction(async tx => {
    await lockActive(tx, 'po', now)
    const setup = await formSetup(tx, input.producerId, id, now)
    const edited = savedOrder(setup, input)
    const editKey = setup.edit ? orderKey(setup.edit.row) : ''
    const orders = setup.stored.map(order => (orderKey(order) === editKey ? edited : order))
    const version = await activateMasterPo(tx, orders, { label: `Ubah ${edited.number}`, note: reason }, ctx, now)
    await auditPo(tx, ctx, meta, now, { action: 'po.updated', number: edited.number, reason, version })
    return edited
  })
  return listItemByKey(ctx, orderKey(order), now)
}

export const deletePurchaseOrder = async (ctx: AuthContext, id: string, reason: string | null, meta: RequestMeta, now = new Date()): Promise<void> => {
  requireManager(ctx)
  const given = reason?.trim() || null
  await db().transaction(async tx => {
    await lockActive(tx, 'po', now)
    const state = (await loadPoState(tx, now)).find(candidate => candidate.row.id === id)
    if (!state) throw new AppError('NOT_FOUND')
    const blocker = deleteBlocker(state.job?.cartons ?? [])
    if (blocker) throw new AppError('VALIDATION_FAILED', { message: blocker })
    if (state.job !== null || state.row.issue > 1) {
      if ((given ?? '').length < 3) throw new AppError('VALIDATION_FAILED', { message: REASON_TOO_SHORT, fields: { reason: REASON_TOO_SHORT } })
      requireStepUp(ctx, now)
    }
    const key = orderKey(state.row)
    const stored = await activeMasterPoOrders(tx)
    const order = stored.find(candidate => orderKey(candidate) === key)
    if (!order) throw new AppError('NOT_FOUND')
    await closeIssue(tx, { state, order, kind: 'hapus', reason: given, ctx, now })
    const version = await activateMasterPo(tx, stored.filter(order => orderKey(order) !== key), { label: `Hapus ${state.row.number}`, note: given }, ctx, now)
    await auditPo(tx, ctx, meta, now, { action: 'po.deleted', number: state.row.number, reason: given, version })
  })
}

const issueFacts = (state: PoState) => {
  const { number, issue, planned, issued, deadline, product, variant, qty } = state.row
  return { number, issue, planned, issued, deadline, product, variant, qty, total: state.totals.total }
}

export const rejectPurchaseOrder = async (ctx: AuthContext, id: string, input: RejectInput & { issue: number }, meta: RequestMeta, now = new Date()): Promise<PoListItem> => {
  requireManager(ctx)
  requireStepUp(ctx, now)
  const reason = input.reason.trim()
  const key = await db().transaction(async tx => {
    await lockActive(tx, 'po', now)
    const setup = await formSetup(tx, '', id, now)
    const old = setup.edit
    const stored = setup.stored.find(candidate => old && orderKey(candidate) === orderKey(old.row))
    if (!old || !stored) throw new AppError('NOT_FOUND')
    requireCurrentIssue(old.row.issue, input.issue)
    const blocker = rejectBlocker(old.job?.cartons ?? [])
    if (blocker) throw new AppError('VALIDATION_FAILED', { message: blocker })
    const { problems, order } = checkRejectInput(input, setup.context)
    if (!order) throw new AppError('VALIDATION_FAILED', { message: problems[0] ?? 'Belum bisa disimpan.' })
    await requireFreeBatch(tx, { manufacturerNo: old.producer.manufacturerNo, number: old.row.number, issued: order.issued, issue: old.row.issue + 1 })
    await closeIssue(tx, { state: old, order: stored, kind: 'reject', reason, ctx, now })
    const orders = setup.stored.map(candidate => (candidate === stored ? order : candidate))
    await activateMasterPo(tx, orders, { label: `Reject ${old.row.number}`, note: reason }, ctx, now)
    const next = (await loadPoState(tx, now, { producerId: old.row.producerId, number: old.row.number }))[0]
    await recordAudit(
      tx,
      meta,
      {
        action: 'po.rejected',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'purchase_order',
        targetId: old.row.number.slice(0, 64),
        reason,
        before: issueFacts(old),
        after: next && issueFacts(next),
      },
      now,
    )
    return orderKey(old.row)
  })
  return listItemByKey(ctx, key, now)
}

export type PoFormOptions = Awaited<ReturnType<typeof purchaseOrderFormOptions>>
