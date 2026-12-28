import { and, eq, inArray, isNotNull, ne, or } from 'drizzle-orm'
import { AppError } from '@/domain/errors'
import { cartonBarcode14, parseCartonBarcode14 } from '@/domain/po/barcode'
import { cartonCode, serialOf } from '@/domain/po/cartons'
import { chooseLabelRun, type LabelRun } from '@/domain/po/label-run'
import { labelYearOf } from '@/domain/po/number'
import type { Executor } from '../db/client'
import { duplicateIndex, isDeadlock } from '../db-errors'
import { cartons, producers, productionJobs } from '../db/schema'

export type LabelSubject = {
  jobId: string
  producer: { code: string; manufacturerNo: number | null }
  number: string
  issued: string
  issue: number
  lots: number
  total: number
  run: LabelRun | null
}

const RETRY_LIMIT = 5
const NOT_READY = 'Kode kardus belum bisa dibuat. Periksa produsen, nomor PO, tanggal terbit, dan BN.'
const LABEL_INDEXES = ['cartons_barcode_unique', 'cartons_code_unique']

const explained = <T>(work: () => T): T => {
  try {
    return work()
  } catch (error) {
    throw new AppError('VALIDATION_FAILED', { message: error instanceof Error ? error.message : NOT_READY })
  }
}

export const cartonCodeAt = (subject: LabelSubject, run: LabelRun, index: number): string => explained(() => cartonCode(subject.producer.code, run.year, subject.number, index, run.suffix))

export const cartonBarcodeAt = (subject: LabelSubject, run: LabelRun, index: number, lotPosition: number): string =>
  explained(() => {
    if (lotPosition < 0) throw new Error(NOT_READY)
    return cartonBarcode14({ manufacturerNo: subject.producer.manufacturerNo ?? 0, serial: serialOf(subject.number) ?? 0, issuedYear: String(run.year), batch: run.batch + lotPosition, index })
  })

export const labelsAt = (subject: LabelSubject, run: LabelRun, index: number, lotPosition: number): { code: string; barcode: string } => ({
  code: cartonCodeAt(subject, run, index),
  barcode: cartonBarcodeAt(subject, run, index, lotPosition),
})

export const usedBatchesOf = async (executor: Executor, input: { manufacturerNo: number; year: number; serial: number }): Promise<number[]> => {
  const jobs = await executor
    .select({ number: productionJobs.number, batch: productionJobs.labelBatch, lots: productionJobs.lots })
    .from(productionJobs)
    .innerJoin(producers, eq(producers.id, productionJobs.producerId))
    .where(and(eq(producers.manufacturerNo, input.manufacturerNo), eq(productionJobs.labelYear, input.year), isNotNull(productionJobs.labelBatch)))
  return jobs.filter(job => serialOf(job.number) === input.serial).flatMap(job => Array.from({ length: Math.max(1, job.lots.length) }, (_, position) => (job.batch ?? 1) + position))
}

export const requireFreeBatch = async (executor: Executor, input: { manufacturerNo: number | null; number: string; issued: string; issue: number }): Promise<void> => {
  const year = labelYearOf(input.number, input.issued)
  const serial = serialOf(input.number)
  if (input.manufacturerNo === null || year === null || serial === null) return
  const usedBatches = await usedBatchesOf(executor, { manufacturerNo: input.manufacturerNo, year, serial })
  explained(() => chooseLabelRun({ issue: input.issue, lots: 1, usedBatches, usedSuffixes: [] }))
}

const usedSuffixesOf = async (executor: Executor, input: { producerCode: string; year: number; serial: number }): Promise<number[]> => {
  const jobs = await executor
    .select({ number: productionJobs.number, suffix: productionJobs.labelSuffix })
    .from(productionJobs)
    .innerJoin(producers, eq(producers.id, productionJobs.producerId))
    .where(and(eq(producers.code, input.producerCode), eq(productionJobs.labelYear, input.year), isNotNull(productionJobs.labelSuffix)))
  return jobs.filter(job => serialOf(job.number) === input.serial).map(job => job.suffix ?? 1)
}

const clashesOf = async (executor: Executor, subject: LabelSubject, run: LabelRun, lots: number) => {
  const indexes = Array.from({ length: subject.total }, (_, offset) => offset + 1)
  const positions = Array.from({ length: lots }, (_, position) => position)
  const codes = new Set(indexes.map(index => cartonCodeAt(subject, run, index)))
  const barcodes = new Set(indexes.flatMap(index => positions.map(position => cartonBarcodeAt(subject, run, index, position))))
  if (codes.size === 0) return { batches: [], suffixTaken: false }
  const taken = await executor
    .select({ code: cartons.code, barcode: cartons.barcode })
    .from(cartons)
    .where(and(ne(cartons.jobId, subject.jobId), or(inArray(cartons.code, [...codes]), inArray(cartons.barcode, [...barcodes]))))
  return {
    batches: taken.flatMap(row => (row.barcode && barcodes.has(row.barcode) ? (parseCartonBarcode14(row.barcode)?.batch ?? []) : [])),
    suffixTaken: taken.some(row => codes.has(row.code)),
  }
}

export const labelRunFor = async (executor: Executor, subject: LabelSubject): Promise<{ run: LabelRun; shiftedFrom: number | null }> => {
  if (subject.run) return { run: subject.run, shiftedFrom: null }
  const year = labelYearOf(subject.number, subject.issued)
  const serial = serialOf(subject.number)
  const { code, manufacturerNo } = subject.producer
  if (year === null || serial === null || manufacturerNo === null) throw new AppError('VALIDATION_FAILED', { message: NOT_READY })
  const lots = Math.max(1, subject.lots)
  const usedBatches = await usedBatchesOf(executor, { manufacturerNo, year, serial })
  const usedSuffixes = await usedSuffixesOf(executor, { producerCode: code, year, serial })
  const choose = () => explained(() => chooseLabelRun({ issue: subject.issue, lots, usedBatches, usedSuffixes }))
  const first = choose()
  for (let choice = first; ; choice = choose()) {
    const run: LabelRun = { year, batch: choice.batch, suffix: choice.suffix }
    const clashes = await clashesOf(executor, subject, run, lots)
    if (clashes.batches.length === 0 && !clashes.suffixTaken) return { run, shiftedFrom: first.shiftedFrom ?? (run.batch === first.batch ? null : first.batch) }
    usedBatches.push(...clashes.batches)
    if (clashes.suffixTaken) usedSuffixes.push(run.suffix)
  }
}

const isLabelRace = (error: unknown): boolean => isDeadlock(error) || LABEL_INDEXES.includes(duplicateIndex(error) ?? '')

export const withLabelRetry = async <T>(work: () => Promise<T>): Promise<T> => {
  for (let attempt = 1; attempt <= RETRY_LIMIT; attempt++) {
    try {
      return await work()
    } catch (error) {
      if (!isLabelRace(error)) throw error
    }
  }
  throw new AppError('VALIDATION_FAILED', { message: 'Label belum bisa dicetak. Coba lagi.' })
}
