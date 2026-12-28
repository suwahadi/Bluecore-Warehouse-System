import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, like, lt, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/mysql-core'
import { AppError } from '@/domain/errors'
import { dashedCartonCode } from '@/domain/packing/scan'
import type { RecordingMarker } from '@/domain/packing/recording'
import { cartonBarcodeKey } from '@/domain/po/barcode'
import { cartonTotals, pcsInCarton } from '@/domain/po/cartons'
import { shortDate } from '@/domain/po/lots'
import { RECORDING_PAGE_SIZE, recordingStatus, wibDayBounds, type RecordingKind, type RecordingStatus } from '@/domain/recordings/rules'
import { db } from '../db/client'
import { escapeLike } from '../db/like'
import { cartons, packingCancellations, poClosures, producers, productionJobs, recordings, users } from '../db/schema'
import type { AuthContext } from '../sessions'
import { visibleJob } from './closure-service'

export type RecordingFilter = { cari?: string; jenis?: RecordingKind; stasiun?: string; packer?: string; tanggal?: string; produsen?: string; halaman?: number }

export type RecordingListItem = {
  id: string
  producer: string
  number: string
  product: string
  variant: string
  cartonIndex: number
  cartonTotal: number
  cartonCode: string
  startedAt: string
  durationMs: number
  packer: string | null
  station: string | null
  typedInputs: number | null
  status: RecordingStatus
  cancelled: boolean
  held: boolean
  issue: number
  rejected: { reason: string; at: string } | null
}

export type RecordingPage = {
  items: RecordingListItem[]
  total: number
  page: number
  pageSize: typeof RECORDING_PAGE_SIZE
  counts: Record<RecordingKind, number>
  options: { stations: string[]; packers: Array<{ id: string; name: string }>; producers: Array<{ id: string; name: string }> }
}

export type RecordingDetail = RecordingListItem & {
  bytes: number
  sha256: string
  deviceName: string
  audio: boolean
  scanned: number | null
  wrongScans: number | null
  weightGrams: number | null
  weightCheck: 'sesuai' | 'menyimpang' | 'manual' | null
  markers: RecordingMarker[]
  items: Array<{ product: string; variant: string; bn: string; ed: string; qty: number; scanned: number | null }>
  cancellation: { by: string; reason: string; at: string } | null
  hold: { by: string; role: 'superadmin' | 'admin'; at: string } | null
  uploadedAt: string | null
  purgedAt: string | null
  canReleaseHold: boolean
}

const notFound = (): AppError => new AppError('NOT_FOUND', { message: 'Rekaman tidak ditemukan.' })

const packers = alias(users, 'packers')
const cancellers = alias(users, 'cancellers')
const holders = alias(users, 'holders')

const KIND_CONDITION: Record<Exclude<RecordingKind, 'semua'>, SQL> = {
  packing: isNull(recordings.cancellationId),
  dibatalkan: isNotNull(recordings.cancellationId),
  manual: gt(recordings.typedInputs, 0),
  hold: isNotNull(recordings.heldAt),
}

const snapshotText = (field: 'product' | 'variant'): SQL => sql`lower(json_unquote(json_extract(${productionJobs.snapshot}, ${`$.${field}`})))`

const producerScope = (ctx: AuthContext, produsen?: string): SQL | undefined => {
  if (ctx.role === 'superadmin') return produsen ? eq(recordings.producerId, produsen) : undefined
  return ctx.role === 'admin' && ctx.producer ? eq(recordings.producerId, ctx.producer.id) : sql`false`
}

const scopeOf = (ctx: AuthContext, produsen?: string): SQL | undefined =>
  and(producerScope(ctx, produsen), inArray(recordings.jobId, db().select({ id: productionJobs.id }).from(productionJobs).where(visibleJob())))

const searchOf = (cari: string | undefined): SQL | undefined => {
  const text = cari?.trim()
  if (!text) return undefined
  const barcode = cartonBarcodeKey(text)
  if (barcode) return eq(cartons.barcode, barcode)
  const pattern = `%${escapeLike((dashedCartonCode(text) ?? text).toLowerCase())}%`
  return or(like(productionJobs.number, pattern), like(cartons.code, pattern), like(snapshotText('product'), pattern), like(snapshotText('variant'), pattern))
}

const filterOf = (filter: RecordingFilter): Array<SQL | undefined> => {
  const day = filter.tanggal ? wibDayBounds(filter.tanggal) : null
  return [
    searchOf(filter.cari),
    filter.jenis && filter.jenis !== 'semua' ? KIND_CONDITION[filter.jenis] : undefined,
    filter.stasiun ? eq(recordings.station, filter.stasiun) : undefined,
    filter.packer ? eq(recordings.packedBy, filter.packer) : undefined,
    day ? gte(recordings.startedAt, day.start) : undefined,
    day ? lt(recordings.startedAt, day.end) : undefined,
  ]
}

const archiveRows = () =>
  db()
    .select({
      id: recordings.id,
      producer: producers.name,
      number: productionJobs.number,
      snapshot: productionJobs.snapshot,
      lots: productionJobs.lots,
      cartonIndex: cartons.index,
      cartonCode: cartons.code,
      startedAt: recordings.startedAt,
      durationMs: recordings.durationMs,
      packer: packers.name,
      station: recordings.station,
      typedInputs: recordings.typedInputs,
      storageKey: recordings.storageKey,
      purgedAt: recordings.purgedAt,
      bytes: recordings.bytes,
      heldAt: recordings.heldAt,
      cancellationId: recordings.cancellationId,
      issue: productionJobs.issue,
      jobActive: productionJobs.active,
      rejectReason: poClosures.reason,
      rejectedAt: poClosures.closedAt,
    })
    .from(recordings)
    .innerJoin(cartons, eq(cartons.id, recordings.cartonId))
    .innerJoin(productionJobs, eq(productionJobs.id, recordings.jobId))
    .innerJoin(producers, eq(producers.id, recordings.producerId))
    .leftJoin(packers, eq(packers.id, recordings.packedBy))
    .leftJoin(poClosures, and(eq(poClosures.jobId, recordings.jobId), eq(poClosures.kind, 'reject')))

type ArchiveRow = Awaited<ReturnType<typeof archiveRows>>[number]

const itemOf = (row: ArchiveRow, now: Date): RecordingListItem => ({
  id: row.id,
  producer: row.producer,
  number: row.number,
  product: row.snapshot.product,
  variant: row.snapshot.variant,
  cartonIndex: row.cartonIndex,
  cartonTotal: row.snapshot.perBox ? cartonTotals(row.snapshot.qty, row.snapshot.perBox).total : 0,
  cartonCode: row.cartonCode,
  startedAt: row.startedAt.toISOString(),
  durationMs: row.durationMs,
  packer: row.packer,
  station: row.station,
  typedInputs: row.typedInputs,
  status: recordingStatus({ ...row, kept: !row.jobActive }, now),
  cancelled: row.cancellationId !== null,
  held: row.heldAt !== null,
  issue: row.issue,
  rejected: row.rejectedAt ? { reason: row.rejectReason ?? '', at: row.rejectedAt.toISOString() } : null,
})

const tally = (condition: SQL) => count(sql`case when ${condition} then 1 end`)

const countsOf = async (scope: SQL | undefined): Promise<Record<RecordingKind, number>> => {
  const [row] = await db()
    .select({ semua: count(), packing: tally(KIND_CONDITION.packing), dibatalkan: tally(KIND_CONDITION.dibatalkan), manual: tally(KIND_CONDITION.manual), hold: tally(KIND_CONDITION.hold) })
    .from(recordings)
    .where(scope)
  return row ?? { semua: 0, packing: 0, dibatalkan: 0, manual: 0, hold: 0 }
}

const optionsOf = async (ctx: AuthContext, scope: SQL | undefined): Promise<RecordingPage['options']> => {
  const stations = await db()
    .selectDistinct({ station: recordings.station })
    .from(recordings)
    .where(and(scope, isNotNull(recordings.station)))
    .orderBy(asc(recordings.station))
  const packerRows = await db().selectDistinct({ id: users.id, name: users.name }).from(recordings).innerJoin(users, eq(users.id, recordings.packedBy)).where(scope).orderBy(asc(users.name), asc(users.id))
  const producerRows = ctx.role === 'superadmin' ? await db().select({ id: producers.id, name: producers.name }).from(producers).where(eq(producers.status, 'active')).orderBy(asc(producers.name)) : []
  return { stations: stations.flatMap(row => (row.station ? [row.station] : [])), packers: packerRows, producers: producerRows }
}

export const listRecordings = async (ctx: AuthContext, filter: RecordingFilter, now = new Date()): Promise<RecordingPage> => {
  const scope = scopeOf(ctx, filter.produsen)
  const where = and(scope, ...filterOf(filter))
  const page = filter.halaman ?? 1
  const rows = await archiveRows()
    .where(where)
    .orderBy(desc(recordings.startedAt), desc(recordings.id))
    .limit(RECORDING_PAGE_SIZE)
    .offset((page - 1) * RECORDING_PAGE_SIZE)
  const [totalRow] = await db()
    .select({ total: count() })
    .from(recordings)
    .innerJoin(cartons, eq(cartons.id, recordings.cartonId))
    .innerJoin(productionJobs, eq(productionJobs.id, recordings.jobId))
    .where(where)
  return {
    items: rows.map(row => itemOf(row, now)),
    total: totalRow?.total ?? 0,
    page,
    pageSize: RECORDING_PAGE_SIZE,
    counts: await countsOf(scope),
    options: await optionsOf(ctx, scope),
  }
}

export const latestRecordingOfCarton = async (ctx: AuthContext, code: string): Promise<string | null> => {
  const normalized = dashedCartonCode(code) ?? code.trim()
  if (!normalized) return null
  const [row] = await db()
    .select({ id: recordings.id })
    .from(recordings)
    .innerJoin(cartons, eq(cartons.id, recordings.cartonId))
    .where(and(eq(cartons.code, normalized), scopeOf(ctx)))
    .orderBy(desc(recordings.startedAt), desc(recordings.id))
    .limit(1)
  return row?.id ?? null
}

export const recordingInScope = async (ctx: AuthContext, id: string) => {
  const [row] = await db()
    .select({ id: recordings.id, storageKey: recordings.storageKey, purgedAt: recordings.purgedAt, bytes: recordings.bytes, startedAt: recordings.startedAt, heldAt: recordings.heldAt, heldBy: recordings.heldBy, heldRole: recordings.heldRole, jobActive: productionJobs.active })
    .from(recordings)
    .innerJoin(productionJobs, eq(productionJobs.id, recordings.jobId))
    .where(and(eq(recordings.id, id), scopeOf(ctx)))
  if (!row) throw notFound()
  return { ...row, kept: !row.jobActive }
}

export const recordingDetail = async (ctx: AuthContext, id: string, now = new Date()): Promise<RecordingDetail> => {
  const [row] = await archiveRows().where(and(eq(recordings.id, id), scopeOf(ctx)))
  if (!row) throw notFound()
  const [extra] = await db()
    .select({
      sha256: recordings.sha256,
      deviceName: recordings.deviceName,
      audio: recordings.audio,
      scanned: recordings.scanned,
      wrongScans: recordings.wrongScans,
      weightGrams: recordings.weightGrams,
      weightCheck: recordings.weightCheck,
      markers: recordings.markers,
      uploadedAt: recordings.uploadedAt,
      heldRole: recordings.heldRole,
      holder: holders.name,
      canceller: cancellers.name,
      cancelReason: packingCancellations.reason,
      cancelledAt: packingCancellations.cancelledAt,
    })
    .from(recordings)
    .leftJoin(holders, eq(holders.id, recordings.heldBy))
    .leftJoin(packingCancellations, eq(packingCancellations.id, recordings.cancellationId))
    .leftJoin(cancellers, eq(cancellers.id, packingCancellations.cancelledBy))
    .where(eq(recordings.id, row.id))
  if (!extra) throw notFound()
  const lot = row.lots.find(item => row.cartonIndex >= item.from && row.cartonIndex <= item.to)
  const { snapshot } = row
  return {
    ...itemOf(row, now),
    bytes: row.bytes,
    sha256: extra.sha256,
    deviceName: extra.deviceName,
    audio: extra.audio,
    scanned: extra.scanned,
    wrongScans: extra.wrongScans,
    weightGrams: extra.weightGrams,
    weightCheck: extra.weightCheck,
    markers: extra.markers,
    items: [{ product: snapshot.product, variant: snapshot.variant, bn: lot?.bn ?? '', ed: lot ? shortDate(lot.ed) : '', qty: snapshot.perBox ? pcsInCarton(snapshot.qty, snapshot.perBox, row.cartonIndex) : 0, scanned: extra.scanned }],
    cancellation: extra.cancelledAt ? { by: extra.canceller ?? '', reason: extra.cancelReason ?? '', at: extra.cancelledAt.toISOString() } : null,
    hold: row.heldAt && extra.heldRole ? { by: extra.holder ?? '', role: extra.heldRole, at: row.heldAt.toISOString() } : null,
    uploadedAt: extra.uploadedAt?.toISOString() ?? null,
    purgedAt: row.purgedAt?.toISOString() ?? null,
    canReleaseHold: row.heldAt !== null && (ctx.role === 'superadmin' || (ctx.role === 'admin' && extra.heldRole === 'admin')),
  }
}
