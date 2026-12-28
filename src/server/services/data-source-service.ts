import { createHash } from 'node:crypto'
import { and, asc, desc, eq, inArray, lte, max, sql } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { cartonCodeClashes, cartonTotals } from '@/domain/po/cartons'
import { numberKeyOf } from '@/domain/po/number'
import { guardRestored, type OrderClosures } from '@/domain/sources/closed-orders'
import { deriveMaster, type ActiveSources, type DerivedOrder, type DeriveProducer } from '@/domain/sources/derive'
import { parseEan13 } from '@/domain/sources/ean'
import { carryCartonWeights, parseKarton03b, RESTORED_WITHOUT_WEIGHT, type KartonContent } from '@/domain/sources/karton'
import { parseKode } from '@/domain/sources/kode'
import { logistoCarton, makerNoOf } from '@/domain/sources/logisto'
import { parseMasterPo, type MasterPoParse, type TabReport } from '@/domain/sources/master-po'
import { applyMasterPoPlan, conflictOutcome, FIELD_LABEL, mergeAudit, NOTHING_CHOSEN, planMasterPo, type ComparedField, type ConflictOutcome, type MergeView } from '@/domain/sources/po-merge'
import type { ParseResult, SourceOrder, StoredOrder } from '@/domain/sources/types'
import {
  diffRows,
  diffView,
  lockViolations,
  orderKey,
  rowsOf,
  SOURCE_INFO,
  SOURCE_KINDS,
  type DiffRow,
  type DiffView,
  type OrderLock,
  type SourceContent,
  type SourceKind,
} from '@/domain/sources/versions'
import { formatDay } from '@/lib/format'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { cartonPrints, cartons, cartonStandards, dataImports, dataSourceActive, dataSourceVersions, manufacturers, productCodes, producers, productionJobs, products, purchaseOrders, users } from '../db/schema'
import { requireStepUp } from '../guards'
import { newId } from '../security'
import { readWorkbook } from '../sources/workbook'
import type { AuthContext } from '../sessions'
import { closuresByKey, reviveDeleted } from './closure-service'

type Origin = 'impor' | 'aplikasi' | 'pulihkan'

export type ActiveVersion = { n: number; label: string; origin: Origin; createdAt: Date; createdBy: string }
export type SourceSummary = { source: SourceKind; name: string; file: string; use: string; active: ActiveVersion | null }
export type ImportReview = DiffView & {
  id: string
  source: SourceKind
  label: string
  rowCount: number
  problems: string[]
  warnings: string[]
  expiresAt: Date
  tabs: TabReport | null
  merge: MergeView | null
}
export type ImportChoice = { note: string | null; replace?: string[]; includeDeleted?: boolean }
export type RestoreChoice = { note: string | null; includeDeleted: boolean }
export type RestorePreview = DiffView & { problems: string[]; warnings: string[]; deleted: string[] }
export type VersionView = { n: number; label: string; origin: Origin; note: string | null; summary: string; createdAt: Date; createdBy: string; active: boolean }
export type HistoryEntry = { source: SourceKind; n: number; label: string; origin: Origin; note: string | null; summary: string; createdAt: Date; createdBy: string }
export type ProductCodeItem = {
  ean13: string
  code: string | null
  name: string
  size: string
  producerName: string
  bnPrefixes: string[]
  poCount: number
  producerNames: string[]
  status: 'Cocok' | 'Perlu review'
  reasons: string[]
}

type StoredReview = Omit<ImportReview, 'id' | 'source' | 'label' | 'expiresAt'>
type ActiveRow = { id: string; n: number; label: string; origin: Origin; sha256: string; content: unknown; createdAt: Date; createdBy: string }
type ActiveVersionRow = Omit<ActiveRow, 'content'>
type ActiveContents = { [K in SourceKind]: { version: ActiveRow; content: SourceContent[K] } | null }

const IMPORT_TTL_MS = 30 * 60 * 1000
const REVIEW_LIMIT = 500
const SAME_CONTENT = 'Isinya sama dengan versi yang sekarang dipakai.'

const EMPTY: SourceContent = { ean: { products: [] }, karton: { rows: [] }, kode: { codes: [], manufacturers: [] }, po: { orders: [] } }

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const contentHash = (content: unknown): string => createHash('sha256').update(JSON.stringify(content)).digest('hex')

const versionColumns = {
  id: dataSourceVersions.id,
  source: dataSourceVersions.source,
  n: dataSourceVersions.n,
  label: dataSourceVersions.label,
  origin: dataSourceVersions.origin,
  note: dataSourceVersions.note,
  summary: dataSourceVersions.summary,
  sha256: dataSourceVersions.sha256,
  createdAt: dataSourceVersions.createdAt,
  createdBy: users.name,
}

const activeVersions = async (executor: Executor, only?: SourceKind[]): Promise<Record<SourceKind, { version: ActiveVersionRow } | null>> => {
  const rows = await executor
    .select(versionColumns)
    .from(dataSourceActive)
    .innerJoin(dataSourceVersions, eq(dataSourceVersions.id, dataSourceActive.versionId))
    .innerJoin(users, eq(users.id, dataSourceVersions.createdBy))
    .where(only ? inArray(dataSourceActive.source, only) : undefined)
  const result: Record<SourceKind, { version: ActiveVersionRow } | null> = { ean: null, karton: null, kode: null, po: null }
  for (const row of rows) result[row.source] = { version: row }
  return result
}

const activeContents = async (executor: Executor, only?: SourceKind[]): Promise<ActiveContents> => {
  const rows = await executor
    .select({ ...versionColumns, content: dataSourceVersions.content })
    .from(dataSourceActive)
    .innerJoin(dataSourceVersions, eq(dataSourceVersions.id, dataSourceActive.versionId))
    .innerJoin(users, eq(users.id, dataSourceVersions.createdBy))
    .where(only ? inArray(dataSourceActive.source, only) : undefined)
  const result: ActiveContents = { ean: null, karton: null, kode: null, po: null }
  for (const row of rows) Object.assign(result, { [row.source]: { version: row, content: row.content } })
  return result
}

const activeSources = (contents: { [K in SourceKind]: SourceContent[K] }): ActiveSources => ({
  orders: contents.po.orders,
  products: contents.ean.products,
  codes: contents.kode.codes,
  manufacturers: contents.kode.manufacturers,
  cartons: contents.karton.rows,
})

const contentsOf = (active: ActiveContents): { [K in SourceKind]: SourceContent[K] } => ({
  ean: active.ean?.content ?? EMPTY.ean,
  karton: active.karton?.content ?? EMPTY.karton,
  kode: active.kode?.content ?? EMPTY.kode,
  po: active.po?.content ?? EMPTY.po,
})

const deriveProducers = async (executor: Executor): Promise<DeriveProducer[]> =>
  executor.select({ id: producers.id, code: producers.code, name: producers.name, manufacturerNo: producers.manufacturerNo }).from(producers)

export const loadLocks = async (executor: Executor): Promise<Map<string, OrderLock>> => {
  const jobs = await executor.select({ id: productionJobs.id, producerId: productionJobs.producerId, number: productionJobs.number, snapshot: productionJobs.snapshot }).from(productionJobs).where(eq(productionJobs.active, true))
  const printedJobs = new Set((await executor.selectDistinct({ jobId: cartons.jobId }).from(cartons).innerJoin(cartonPrints, eq(cartonPrints.cartonId, cartons.id))).map(row => row.jobId))
  return new Map(jobs.map(job => [orderKey(job), { state: printedJobs.has(job.id) ? 'printed' : 'prepared', snapshot: job.snapshot }]))
}

const parseFor = (source: Exclude<SourceKind, 'po'>, file: { name: string; bytes: Uint8Array }): ParseResult<unknown> => {
  const workbook = readWorkbook(file.name, file.bytes)
  if (source === 'ean') return parseEan13(workbook)
  if (source === 'kode') return parseKode(workbook)
  return parseKarton03b(workbook)
}

type Evaluation = { content: unknown; diff: ReturnType<typeof diffRows>; problems: string[]; warnings: string[]; derived: DerivedOrder[] }

const LISTED_ORDERS = 10

const MAX_CARTONS = 999

const listedNumbers = (numbers: string[]): string => `${numbers.slice(0, LISTED_ORDERS).join(', ')}${numbers.length > LISTED_ORDERS ? `, dan ${numbers.length - LISTED_ORDERS} PO lain` : ''}`

const oversizedOrders = (orders: DerivedOrder[]): string[] => orders.filter(order => order.perBox !== null && cartonTotals(order.qty, order.perBox).total > MAX_CARTONS).map(order => order.number)

const newlyOversized = (before: DerivedOrder[], after: DerivedOrder[]): string[] => {
  const known = new Set(oversizedOrders(before))
  const numbers = oversizedOrders(after).filter(number => !known.has(number))
  return numbers.length === 0 ? [] : [`${numbers.length} PO lebih dari ${MAX_CARTONS} kardus: ${listedNumbers(numbers)}. Pecah menjadi beberapa PO.`]
}

const newlyAffectedOrders = (before: DerivedOrder[], after: DerivedOrder[]): string[] => {
  const issuesBefore = new Map(before.map(order => [orderKey(order), order.issues]))
  const numbersByIssue = new Map<string, string[]>()
  for (const order of after) {
    const previous = issuesBefore.get(orderKey(order))
    if (!previous) continue
    for (const issue of order.issues.filter(issue => !previous.includes(issue))) numbersByIssue.set(issue, [...(numbersByIssue.get(issue) ?? []), order.number])
  }
  return [...numbersByIssue].map(([issue, numbers]) => `${numbers.length} PO menjadi Perlu review (${issue}): ${listedNumbers(numbers)}.`)
}

const evaluate = (source: SourceKind, current: ActiveContents, nextContent: unknown, producerList: DeriveProducer[], orderLocks: ReadonlyMap<string, OrderLock>): Evaluation => {
  const before = contentsOf(current)
  const after = { ...before, [source]: nextContent } as typeof before
  const diff = diffRows(rowsOf(source, before[source]), rowsOf(source, after[source]))
  const derivedBefore = deriveMaster(activeSources(before), producerList)
  const derivedAfter = deriveMaster(activeSources(after), producerList)
  const locks = lockViolations(derivedBefore.orders, derivedAfter.orders, orderLocks)
  const previousWarnings = new Set(derivedBefore.warnings)
  const previousClashes = new Set(cartonCodeClashes(derivedBefore.orders))
  return {
    content: nextContent,
    diff,
    problems: [...locks.problems, ...cartonCodeClashes(derivedAfter.orders).filter(clash => !previousClashes.has(clash))],
    warnings: [
      ...(source === 'po' ? derivedAfter.boxMismatches : []),
      ...derivedAfter.warnings.filter(warning => !previousWarnings.has(warning)),
      ...newlyAffectedOrders(derivedBefore.orders, derivedAfter.orders),
      ...newlyOversized(derivedBefore.orders, derivedAfter.orders),
      ...locks.warnings,
    ],
    derived: derivedAfter.orders,
  }
}

export const derivedOrdersWith = async (executor: Executor, orders: StoredOrder[]): Promise<DerivedOrder[]> =>
  deriveMaster(activeSources({ ...contentsOf(await activeContents(executor)), po: { orders } }), await deriveProducers(executor)).orders

export const activeMasterPoOrders = async (executor: Executor): Promise<SourceContent['po']['orders']> => (await activeContents(executor, ['po'])).po?.content.orders ?? []

const sourceSummary = (source: SourceKind, active: { version: ActiveVersionRow } | null): SourceSummary => ({
  source,
  ...SOURCE_INFO[source],
  active: active ? { n: active.version.n, label: active.version.label, origin: active.version.origin, createdAt: active.version.createdAt, createdBy: active.version.createdBy } : null,
})

export const listSources = async (): Promise<SourceSummary[]> => {
  const active = await activeVersions(db())
  return SOURCE_KINDS.map(source => sourceSummary(source, active[source]))
}

type CheckedImport = { content: unknown; review: StoredReview }

const checkSource = async (source: Exclude<SourceKind, 'po'>, parsed: ParseResult<unknown>, current: ActiveContents, producerList: DeriveProducer[]): Promise<CheckedImport> => {
  const nextContent = source === 'karton' ? carryCartonWeights(parsed.content as KartonContent, current.karton?.content ?? null) : parsed.content
  const evaluation = evaluate(source, current, nextContent, producerList, await loadLocks(db()))
  const identical = evaluation.diff.summary === 'Tidak ada perbedaan'
  return {
    content: evaluation.content,
    review: {
      rowCount: rowsOf(source, parsed.content as never).length,
      ...diffView(evaluation.diff, REVIEW_LIMIT),
      problems: [...parsed.problems, ...evaluation.problems, ...(identical ? [SAME_CONTENT] : [])],
      warnings: [...parsed.warnings, ...evaluation.warnings],
      tabs: null,
      merge: null,
    },
  }
}

const fieldText = (field: ComparedField, value: string): string => {
  if (value === '') return '—'
  if (field === 'planned' || field === 'issued' || field === 'deadline') return formatDay(value)
  if (field === 'qty') return Number(value).toLocaleString('id-ID')
  return value
}

const UNLOCKED: ConflictOutcome = { locked: null, notes: [] }

const rejectedWarning = (numbers: string[], rule: string): string[] => (numbers.length === 0 ? [] : [`${numbers.length} PO pernah di-reject. ${rule}`])

const checkMasterPo = async (parsed: MasterPoParse, current: ActiveContents, producerList: DeriveProducer[], closures: OrderClosures): Promise<CheckedImport> => {
  const fileOrders = parsed.content.orders
  const base = { rowCount: fileOrders.length, tabs: parsed.tabs }
  if (parsed.problems.length > 0) {
    return { content: parsed.content, review: { ...base, ...diffView(diffRows([], []), REVIEW_LIMIT), problems: parsed.problems, warnings: parsed.warnings, merge: null } }
  }
  const orders = current.po?.content.orders ?? []
  const plan = planMasterPo(orders, fileOrders, closures)
  const kept = applyMasterPoPlan(orders, fileOrders, new Set(), closures, false)
  const replacedAll = applyMasterPoPlan(orders, fileOrders, new Set(plan.conflicts.map(conflict => conflict.key)), closures, false)
  const locks = await loadLocks(db())
  const evaluation = evaluate('po', current, { orders: kept }, producerList, locks)
  const replacedDerived = deriveMaster(activeSources({ ...contentsOf(current), po: { orders: replacedAll } }), producerList).orders
  const outcomes = new Map(
    evaluation.derived.flatMap((order, index) => {
      const replaced = replacedDerived[index]
      return replaced ? [[orderKey(order), conflictOutcome(order, replaced, locks.get(orderKey(order)))] as const] : []
    }),
  )
  const merge: MergeView = {
    same: plan.same,
    conflicts: plan.conflicts.map(conflict => ({
      key: conflict.key,
      number: conflict.number,
      label: conflict.label,
      changes: conflict.changes.map(change => ({ label: FIELD_LABEL[change.field], before: fieldText(change.field, change.before), after: fieldText(change.field, change.after) })),
      ...(outcomes.get(conflict.key) ?? UNLOCKED),
    })),
    missingColumns: parsed.missingColumns,
    deleted: plan.deleted.map(order => order.number),
  }
  return {
    content: parsed.content,
    review: { ...base, ...diffView(evaluation.diff, REVIEW_LIMIT), problems: evaluation.problems, warnings: [...parsed.warnings, ...rejectedWarning(plan.protectedNumbers, 'Data dari file tidak dipakai.'), ...evaluation.warnings], merge },
  }
}

export const startImport = async (ctx: AuthContext, source: SourceKind, file: { name: string; bytes: Uint8Array }, now = new Date()): Promise<ImportReview> => {
  await db().delete(dataImports).where(lte(dataImports.expiresAt, now))
  const producerList = await deriveProducers(db())
  const current = await activeContents(db())
  const { content, review } =
    source === 'po' ? await checkMasterPo(parseMasterPo(readWorkbook(file.name, file.bytes), producerList), current, producerList, await closuresByKey(db())) : await checkSource(source, parseFor(source, file), current, producerList)
  const id = newId()
  const label = file.name.slice(0, 160)
  const expiresAt = new Date(now.getTime() + IMPORT_TTL_MS)
  await db()
    .insert(dataImports)
    .values({ id, source, label, sha256: sha256(file.bytes), content, review, baseVersionId: current[source]?.version.id ?? null, createdBy: ctx.userId, expiresAt })
  return { id, source, label, expiresAt, ...review }
}

export const lockActive = async (executor: Executor, source: SourceKind, now: Date): Promise<string | null> => {
  await executor
    .insert(dataSourceActive)
    .values(SOURCE_KINDS.map(kind => ({ source: kind, versionId: null, updatedAt: now })))
    .onDuplicateKeyUpdate({ set: { source: sql`${dataSourceActive.source}` } })
  const rows = await executor.select({ source: dataSourceActive.source, versionId: dataSourceActive.versionId }).from(dataSourceActive).orderBy(dataSourceActive.source).for('update')
  return rows.find(row => row.source === source)?.versionId ?? null
}

const nextNumber = async (executor: Executor, source: SourceKind): Promise<number> => {
  const [row] = await executor.select({ n: max(dataSourceVersions.n) }).from(dataSourceVersions).where(eq(dataSourceVersions.source, source))
  return (row?.n ?? 0) + 1
}

const activate = async (
  executor: Executor,
  source: SourceKind,
  version: { label: string; origin: Origin; note: string | null; summary: string; sha256: string; content: unknown },
  ctx: AuthContext,
  now: Date,
): Promise<number> => {
  const id = newId()
  const n = await nextNumber(executor, source)
  await executor.insert(dataSourceVersions).values({ id, source, n, ...version, createdBy: ctx.userId, createdAt: now })
  await executor.update(dataSourceActive).set({ versionId: id, updatedAt: now }).where(eq(dataSourceActive.source, source))
  const orders = await rebuildWorkTables(executor, now)
  if (source === 'po') await reviveDeleted(executor, orders, now)
  return n
}

export const activateMasterPo = async (tx: Executor, orders: StoredOrder[], version: { label: string; note: string | null }, ctx: AuthContext, now: Date): Promise<{ n: number; summary: string }> => {
  await lockActive(tx, 'po', now)
  const current = await activeContents(tx)
  const content = { orders }
  const evaluation = evaluate('po', current, content, await deriveProducers(tx), await loadLocks(tx))
  const [problem] = evaluation.problems
  if (problem) throw new AppError('VALIDATION_FAILED', { message: problem })
  const summary = evaluation.diff.summary.slice(0, 200)
  return { n: await activate(tx, 'po', { label: version.label.slice(0, 160), origin: 'aplikasi', note: version.note, summary, sha256: contentHash(content), content }, ctx, now), summary }
}

const inChunks = async <T>(items: T[], size: number, write: (chunk: T[]) => Promise<unknown>): Promise<void> => {
  for (let start = 0; start < items.length; start += size) await write(items.slice(start, start + size))
}

export const rebuildWorkTables = async (executor: Executor, now: Date): Promise<DerivedOrder[]> => {
  const contents = contentsOf(await activeContents(executor))
  const derived = deriveMaster(activeSources(contents), await deriveProducers(executor))
  await executor.delete(products)
  await inChunks(derived.products, 500, chunk =>
    executor.insert(products).values(
      chunk.map(product => ({
        ean13: product.ean13,
        code: product.code,
        name: product.name,
        size: product.size,
        producerName: product.producerName,
        cartonPackage: product.carton?.package ?? null,
        perBox: product.carton?.perBox ?? null,
        box: product.carton?.box ?? null,
      })),
    ),
  )
  await executor.delete(productCodes)
  await inChunks(contents.kode.codes, 500, chunk => executor.insert(productCodes).values(chunk))
  await executor.delete(manufacturers)
  await inChunks(contents.kode.manufacturers, 500, chunk => executor.insert(manufacturers).values(chunk))
  await executor.delete(cartonStandards)
  await inChunks(
    derived.cartons.map((carton, position) => ({ ...carton, position })),
    500,
    chunk =>
      executor.insert(cartonStandards).values(
        chunk.map(carton => ({
          position: carton.position,
          package: carton.package,
          size: carton.size,
          perBox: carton.perBox,
          box: carton.box,
          status: carton.status,
          users: carton.users,
          codes: carton.codes,
          layout: carton.layout,
          layer: carton.layer,
          partitionNote: carton.partition,
          weightGrams: carton.weightGrams ?? null,
        })),
      ),
  )
  const closures = await closuresByKey(executor)
  const existing = await executor.select({ id: purchaseOrders.id, producerId: purchaseOrders.producerId, number: purchaseOrders.number }).from(purchaseOrders)
  const idByKey = new Map(existing.map(row => [orderKey(row), row.id]))
  const rows = derived.orders.map((order, position) => ({
    id: idByKey.get(orderKey(order)) ?? newId(),
    producerId: order.producerId,
    number: order.number,
    position,
    no: order.no,
    planned: order.planned,
    issued: order.issued,
    deadline: order.deadline,
    product: order.product,
    variant: order.variant,
    sku: order.sku,
    qty: order.qty,
    origin: order.origin,
    filePerBox: order.fileBox.perBox,
    fileBox: order.fileBox.box,
    ean13: order.ean13,
    productCode: order.code,
    perBox: order.perBox,
    box: order.box,
    cartonWeightGrams: order.cartonWeightGrams,
    issues: order.issues,
    issue: 1 + (closures.get(numberKeyOf(order))?.rejects ?? 0),
    updatedAt: now,
  }))
  const keep = new Set(rows.map(row => row.id))
  const stale = existing.filter(row => !keep.has(row.id)).map(row => row.id)
  await inChunks(stale, 500, chunk => executor.delete(purchaseOrders).where(inArray(purchaseOrders.id, chunk)))
  const updatable = ['position', 'no', 'planned', 'issued', 'deadline', 'product', 'variant', 'sku', 'qty', 'origin', 'filePerBox', 'fileBox', 'ean13', 'productCode', 'perBox', 'box', 'cartonWeightGrams', 'issues', 'issue', 'updatedAt'] as const
  await inChunks(rows, 500, chunk =>
    executor
      .insert(purchaseOrders)
      .values(chunk)
      .onDuplicateKeyUpdate({ set: Object.fromEntries(updatable.map(column => [column, sql.raw(`values(\`${purchaseOrders[column].name}\`)`)])) }),
  )
  return derived.orders
}

const chosenMasterPo = (orders: StoredOrder[], fileOrders: SourceOrder[], replace: string[], closures: OrderClosures, includeDeleted: boolean, fileSha256: string) => {
  const plan = planMasterPo(orders, fileOrders, closures)
  const conflictKeys = new Set(plan.conflicts.map(conflict => conflict.key))
  if (replace.some(key => !conflictKeys.has(key))) throw new AppError('VALIDATION_FAILED', { message: 'Pilihan Ganti tidak cocok dengan hasil periksa. Tutup, lalu periksa lagi.' })
  const chosen = new Set(replace)
  const readded = includeDeleted ? plan.deleted.length : 0
  if (plan.added.length + readded === 0 && chosen.size === 0) throw new AppError('VALIDATION_FAILED', { message: NOTHING_CHOSEN })
  const content = { orders: applyMasterPoPlan(orders, fileOrders, chosen, closures, includeDeleted) }
  return { content, sha256: contentHash(content), audit: { ...mergeAudit(plan, chosen, includeDeleted), fileSha256 } }
}

export const applyImport = async (ctx: AuthContext, source: SourceKind, importId: string, choice: ImportChoice, meta: RequestMeta, now = new Date()): Promise<SourceSummary> => {
  const replace = choice.replace ?? []
  if (source !== 'po' && replace.length > 0) throw new AppError('VALIDATION_FAILED', { message: 'Pilihan Ganti hanya untuk Master PO.' })
  await db().transaction(async tx => {
    const [pending] = await tx
      .select()
      .from(dataImports)
      .where(and(eq(dataImports.id, importId), eq(dataImports.source, source)))
      .for('update')
    const review = pending?.review as StoredReview | undefined
    const beforeMergeRules = source === 'po' && review !== undefined && !('merge' in review)
    if (!pending || !review || beforeMergeRules || pending.expiresAt.getTime() <= now.getTime()) throw new AppError('VALIDATION_FAILED', { message: 'Hasil periksa sudah kedaluwarsa. Unggah file lagi.' })
    requireStepUp(ctx, now)
    if (review.problems.length > 0) throw new AppError('VALIDATION_FAILED', { message: 'Belum bisa disimpan.' })
    const activeVersionId = await lockActive(tx, source, now)
    if (activeVersionId !== pending.baseVersionId) throw new AppError('VERSION_CONFLICT', { message: 'Sumber ini baru diubah. Tutup, lalu periksa lagi.' })
    const current = await activeContents(tx)
    const version =
      source === 'po'
        ? chosenMasterPo(current.po?.content.orders ?? [], (pending.content as SourceContent['po']).orders, replace, await closuresByKey(tx), choice.includeDeleted ?? false, pending.sha256)
        : { content: pending.content, sha256: pending.sha256, audit: {} }
    const evaluation = evaluate(source, current, version.content, await deriveProducers(tx), await loadLocks(tx))
    const [problem] = evaluation.problems
    if (problem) throw new AppError('VALIDATION_FAILED', { message: problem })
    const summary = (source === 'po' ? evaluation.diff.summary : review.summary).slice(0, 200)
    const n = await activate(tx, source, { label: pending.label, origin: 'impor', note: choice.note, summary, sha256: version.sha256, content: version.content }, ctx, now)
    await recordAudit(
      tx,
      meta,
      {
        action: 'data_source.imported',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'data_source',
        targetId: source,
        reason: choice.note ?? undefined,
        after: { n, label: pending.label, summary, ...version.audit },
      },
      now,
    )
    await tx.delete(dataImports).where(eq(dataImports.id, importId))
  })
  return sourceSummary(source, (await activeVersions(db(), [source]))[source])
}

const restoredContent = async (executor: Executor, source: SourceKind, content: unknown, current: ActiveContents, includeDeleted: boolean) => {
  if (source === 'karton') return { content: carryCartonWeights(content as KartonContent, current.karton?.content ?? null) as unknown, protectedNumbers: [], deleted: [] }
  if (source !== 'po') return { content, protectedNumbers: [], deleted: [] }
  const { orders, protectedNumbers, deletedNumbers } = guardRestored((content as SourceContent['po']).orders, current.po?.content.orders ?? [], await closuresByKey(executor), includeDeleted)
  return { content: { orders } as unknown, protectedNumbers, deleted: deletedNumbers }
}

const restoreEvaluation = async (executor: Executor, source: SourceKind, n: number, includeDeleted: boolean) => {
  const [version] = await executor
    .select()
    .from(dataSourceVersions)
    .where(and(eq(dataSourceVersions.source, source), eq(dataSourceVersions.n, n)))
  if (!version) throw new AppError('NOT_FOUND')
  const current = await activeContents(executor)
  const withoutWeights = source === 'karton' && (version.content as KartonContent).weightColumn !== true
  const { content, protectedNumbers, deleted } = await restoredContent(executor, source, version.content, current, includeDeleted)
  const evaluation = evaluate(source, current, content, await deriveProducers(executor), await loadLocks(executor))
  const guarded = source === 'po' && contentHash(content) !== contentHash(version.content)
  const sameAsActive = guarded ? contentHash(content) === contentHash(current.po?.content) : current[source]?.version.sha256 === version.sha256
  const identical = sameAsActive && evaluation.diff.summary === 'Tidak ada perbedaan'
  const warnings = [...(withoutWeights ? [RESTORED_WITHOUT_WEIGHT] : []), ...rejectedWarning(protectedNumbers, 'Data terbitan aktifnya tetap dipakai.'), ...evaluation.warnings]
  return { version, guarded, deleted, evaluation: { ...evaluation, warnings }, problems: [...(identical ? [SAME_CONTENT] : []), ...evaluation.problems] }
}

export const restorePreview = async (source: SourceKind, n: number, includeDeleted: boolean): Promise<RestorePreview> => {
  const { evaluation, problems, deleted } = await restoreEvaluation(db(), source, n, includeDeleted)
  return { ...diffView(evaluation.diff, REVIEW_LIMIT), problems, warnings: evaluation.warnings, deleted }
}

export const restoreVersion = async (ctx: AuthContext, source: SourceKind, n: number, choice: RestoreChoice, meta: RequestMeta, now = new Date()): Promise<SourceSummary> => {
  requireStepUp(ctx, now)
  await db().transaction(async tx => {
    await lockActive(tx, source, now)
    const { version, guarded, evaluation, problems } = await restoreEvaluation(tx, source, n, choice.includeDeleted)
    if (problems.length > 0) throw new AppError('VALIDATION_FAILED', { message: problems[0] })
    const created = await activate(
      tx,
      source,
      { label: `Pulihan versi ${n}: ${version.label}`.slice(0, 160), origin: 'pulihkan', note: choice.note, summary: (guarded ? `Dari versi ${n}: ${evaluation.diff.summary}` : `Isi sama dengan versi ${n}`).slice(0, 200), sha256: guarded ? contentHash(evaluation.content) : version.sha256, content: evaluation.content },
      ctx,
      now,
    )
    await recordAudit(
      tx,
      meta,
      { action: 'data_source.restored', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'data_source', targetId: source, reason: choice.note ?? undefined, after: { n: created, restoredFrom: n } },
      now,
    )
  })
  return sourceSummary(source, (await activeVersions(db(), [source]))[source])
}

export const listVersions = async (source: SourceKind): Promise<VersionView[]> => {
  const [active] = await db().select({ versionId: dataSourceActive.versionId }).from(dataSourceActive).where(eq(dataSourceActive.source, source))
  const rows = await db()
    .select(versionColumns)
    .from(dataSourceVersions)
    .innerJoin(users, eq(users.id, dataSourceVersions.createdBy))
    .where(eq(dataSourceVersions.source, source))
    .orderBy(desc(dataSourceVersions.n))
  return rows.map(row => ({ n: row.n, label: row.label, origin: row.origin, note: row.note, summary: row.summary, createdAt: row.createdAt, createdBy: row.createdBy, active: row.id === active?.versionId }))
}

export const versionRows = async (source: SourceKind, n: number): Promise<DiffRow[]> => {
  const [version] = await db()
    .select({ content: dataSourceVersions.content })
    .from(dataSourceVersions)
    .where(and(eq(dataSourceVersions.source, source), eq(dataSourceVersions.n, n)))
  if (!version) throw new AppError('NOT_FOUND')
  return rowsOf(source, version.content as SourceContent[typeof source])
}

export const sourceHistory = async (limit = 100): Promise<HistoryEntry[]> => {
  const rows = await db().select(versionColumns).from(dataSourceVersions).innerJoin(users, eq(users.id, dataSourceVersions.createdBy)).orderBy(desc(dataSourceVersions.createdAt), desc(dataSourceVersions.n)).limit(limit)
  return rows.map(row => ({ source: row.source, n: row.n, label: row.label, origin: row.origin, note: row.note, summary: row.summary, createdAt: row.createdAt, createdBy: row.createdBy }))
}

export const productCodeView = async (): Promise<{ items: ProductCodeItem[]; manufacturers: Array<{ m: number; name: string }>; warnings: string[] }> => {
  const [productRows, orderRows, manufacturerRows, producerRows, active] = await Promise.all([
    db().select().from(products).orderBy(asc(products.name), asc(products.size)),
    db().select({ ean13: purchaseOrders.ean13, producerId: purchaseOrders.producerId }).from(purchaseOrders),
    db().select().from(manufacturers).orderBy(asc(manufacturers.m)),
    db().select({ id: producers.id, code: producers.code, name: producers.name, manufacturerNo: producers.manufacturerNo, status: producers.status }).from(producers),
    activeContents(db()),
  ])
  const producerById = new Map(producerRows.map(producer => [producer.id, producer]))
  const items = productRows.map(product => {
    const owners = [...new Set(orderRows.filter(order => order.ean13 === product.ean13).map(order => order.producerId))].flatMap(id => producerById.get(id) ?? [])
    const reasons = [...(product.code ? [] : ['Kode produk belum ada']), ...(product.code && product.perBox === null && !logistoCarton(makerNoOf(product.ean13), product) ? ['Isi per kardus belum ada di 03B'] : [])]
    return {
      ean13: product.ean13,
      code: product.code,
      name: product.name,
      size: product.size,
      producerName: product.producerName,
      bnPrefixes: product.code ? owners.map(owner => `${product.code}/${owner.manufacturerNo ?? 'M'}/`) : [],
      poCount: orderRows.filter(order => order.ean13 === product.ean13).length,
      producerNames: owners.map(owner => owner.name),
      status: reasons.length ? ('Perlu review' as const) : ('Cocok' as const),
      reasons,
    }
  })
  const known = new Set(manufacturerRows.map(row => row.m))
  const derived = deriveMaster(activeSources(contentsOf(active)), producerRows)
  const producerWarnings = producerRows
    .filter(producer => producer.status === 'active' && (producer.manufacturerNo === null || !known.has(producer.manufacturerNo)))
    .map(producer => (producer.manufacturerNo === null ? `${producer.name}: nomor manufacturer belum diisi` : `${producer.name}: nomor manufacturer ${producer.manufacturerNo} tidak ada di daftar Kode Manufacturer`))
  return { items, manufacturers: manufacturerRows, warnings: [...derived.warnings, ...producerWarnings] }
}
