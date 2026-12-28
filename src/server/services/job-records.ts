import { and, asc, eq, inArray, ne } from 'drizzle-orm'
import type { HoldNote, LackNote } from '@/domain/packing/notes'
import type { CartonStatusKey } from '@/domain/packing/next-carton'
import type { WeightCheckKind } from '@/domain/packing/weight'
import type { BatchSize, SheetKind } from '@/domain/po/batch-sheet'
import { cartonTotals, pcsInCarton } from '@/domain/po/cartons'
import type { LabelRun } from '@/domain/po/label-run'
import type { Lot } from '@/domain/po/lots'
import { reprintLeft, type ReprintPermit, type ReprintView } from '@/domain/po/reprint'
import { cartonStatusLabel, type CartonStatusLabel, type JobSnapshot } from '@/domain/po/status'
import type { Executor } from '../db/client'
import { batchLabelPrints, cartonLacks, cartonPrints, cartons, packingCancellations, packingHolds, productionJobs, reprintRequests, shipments, users } from '../db/schema'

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

type PrintRecord = { cartonId: string; runId: string; printedAt: Date; by: string; reason: string | null }

export type CartonRecord = { id: string; index: number; code: string; barcode: string | null; status: CartonStatusKey; station: string | null; shipmentId: string | null; shipmentNumber: string | null; prints: PrintRecord[]; packing: CartonPacking | null; cancellations: Array<{ at: string; by: string; reason: string }> }

export type BatchLabelPrint = { at: string; by: string; size: BatchSize; sheet: SheetKind }

export type ReprintRecord = Omit<ReprintView, 'poId' | 'number' | 'producer'> & { left: number[] }

export type PoJob = { id: string; snapshot: JobSnapshot; lots: Lot[]; version: number; issue: number; run: LabelRun | null; cartons: CartonRecord[]; holds: HoldNote[]; lacks: LackNote[]; batchLabels: BatchLabelPrint[]; reprints: ReprintRecord[] }

export type PoProducer = { id: string; code: string; name: string; labelName: string | null; manufacturerNo: number | null }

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

export const cartonPackingOf = (carton: typeof cartons.$inferSelect, nameOf: (id: string | null) => string): CartonPacking | null => {
  if (carton.status === 'packing' && carton.packingBy) return { by: nameOf(carton.packingBy), done: false, weightGrams: null, at: null, weightCheck: null, labelGrams: null, diffGrams: null, confirmedAt: null }
  if ((carton.status === 'selesai' || carton.status === 'terkirim' || carton.status === 'ditarik') && carton.closedBy)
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

export const isArchived = (job: PoJob | null): boolean => {
  if (!job?.snapshot.perBox) return false
  const { total } = cartonTotals(job.snapshot.qty, job.snapshot.perBox)
  return total > 0 && job.cartons.filter(carton => carton.status === 'terkirim').length === total
}

export const loadJobRecords = async (executor: Executor, jobIds: readonly string[] | null): Promise<Map<string, PoJob>> => {
  const jobRows = await executor
    .select()
    .from(productionJobs)
    .where(jobIds ? inArray(productionJobs.id, jobIds) : eq(productionJobs.active, true))
  const cartonRows = await executor.select().from(cartons).where(jobIds ? inArray(cartons.jobId, jobIds) : undefined)
  const cartonIds = cartonRows.map(carton => carton.id)
  const printRows = await executor
    .select({ cartonId: cartonPrints.cartonId, runId: cartonPrints.runId, printedAt: cartonPrints.printedAt, by: users.name, reason: cartonPrints.reason })
    .from(cartonPrints)
    .innerJoin(users, eq(users.id, cartonPrints.printedBy))
    .where(jobIds ? inArray(cartonPrints.cartonId, cartonIds) : undefined)
    .orderBy(asc(cartonPrints.printedAt), asc(cartonPrints.id))

  const names = new Map((await executor.select({ id: users.id, name: users.name }).from(users)).map(user => [user.id, user.name]))
  const nameOf = (id: string | null): string => (id ? (names.get(id) ?? '') : '')
  const reprintsByJob = Map.groupBy(await executor.select().from(reprintRequests).where(and(jobIds ? inArray(reprintRequests.jobId, jobIds) : undefined, ne(reprintRequests.kind, 'sj'))), row => row.jobId)
  const shipmentIds = [...new Set(cartonRows.flatMap(carton => (carton.shipmentId ? [carton.shipmentId] : [])))]
  const shipmentNumbers = new Map(
    (shipmentIds.length > 0 ? await executor.select({ id: shipments.id, number: shipments.number }).from(shipments).where(inArray(shipments.id, shipmentIds)) : []).map(row => [row.id, row.number]),
  )
  const cancellationsByCarton = Map.groupBy(
    await executor.select().from(packingCancellations).where(jobIds ? inArray(packingCancellations.cartonId, cartonIds) : undefined).orderBy(asc(packingCancellations.cancelledAt)),
    row => row.cartonId,
  )
  const batchesByJob = Map.groupBy(
    await executor.select().from(batchLabelPrints).where(jobIds ? inArray(batchLabelPrints.jobId, jobIds) : undefined).orderBy(asc(batchLabelPrints.printedAt), asc(batchLabelPrints.id)),
    row => row.jobId,
  )
  const holdsByJob = Map.groupBy(await executor.select().from(packingHolds).where(jobIds ? inArray(packingHolds.jobId, jobIds) : undefined).orderBy(asc(packingHolds.at)), row => row.jobId)
  const lacksByCarton = Map.groupBy(await executor.select().from(cartonLacks).where(jobIds ? inArray(cartonLacks.cartonId, cartonIds) : undefined).orderBy(asc(cartonLacks.at)), row => row.cartonId)
  const printsByCarton = Map.groupBy(printRows, print => print.cartonId)
  const cartonsByJob = Map.groupBy(
    cartonRows.map(carton => ({ id: carton.id, jobId: carton.jobId, index: carton.index, code: carton.code, barcode: carton.barcode, status: carton.status, station: carton.packingStation, shipmentId: carton.shipmentId, shipmentNumber: carton.shipmentId ? (shipmentNumbers.get(carton.shipmentId) ?? null) : null, prints: printsByCarton.get(carton.id) ?? [], packing: cartonPackingOf(carton, nameOf), cancellations: (cancellationsByCarton.get(carton.id) ?? []).map(row => ({ at: row.cancelledAt.toISOString(), by: nameOf(row.cancelledBy), reason: row.reason })) })),
    carton => carton.jobId,
  )
  const lacksOf = (jobCartons: CartonRecord[]): LackNote[] =>
    jobCartons.flatMap(carton => {
      const last = lacksByCarton.get(carton.id)?.at(-1)
      return last && (carton.status === 'siap' || carton.status === 'packing') ? [{ index: carton.index, qty: last.qty, scanned: last.scanned, by: nameOf(last.by) }] : []
    })
  return new Map(
    jobRows.map(job => {
      const jobCartons = (cartonsByJob.get(job.id) ?? []).sort((a, b) => a.index - b.index)
      const shipped = new Set(jobCartons.filter(carton => carton.status === 'terkirim').map(carton => carton.index))
      return [
        job.id,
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
}

export type PlannedLabels = (index: number) => { code: string | null; barcode: string | null }

const unlabelled: PlannedLabels = () => ({ code: null, barcode: null })

export const cartonRowsFor = (job: PoJob, contents: { qty: number; perBox: number | null }, planned: PlannedLabels = unlabelled): CartonRow[] => {
  const { qty, perBox } = contents
  if (!perBox) return []
  return Array.from({ length: cartonTotals(qty, perBox).total }, (_, offset) => {
    const index = offset + 1
    const record = job.cartons.find(carton => carton.index === index)
    const last = record?.prints.at(-1)
    const labels = record ?? planned(index)
    return {
      id: record?.id ?? null,
      index,
      code: labels.code,
      barcode: labels.barcode,
      qty: pcsInCarton(qty, perBox, index),
      bn: job.lots.find(lot => index >= lot.from && index <= lot.to)?.bn ?? null,
      print: last ? { by: last.by, count: record?.prints.length ?? 0, reason: last.reason, at: last.printedAt.toISOString() } : null,
      status: record ? cartonStatusLabel(record.status, record.shipmentId) : null,
      shipment: record?.shipmentNumber ?? null,
      packing: record?.packing ?? null,
      cancellations: record?.cancellations ?? [],
    }
  })
}
