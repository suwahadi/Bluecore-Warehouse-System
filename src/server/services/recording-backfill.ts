import { eq, isNotNull } from 'drizzle-orm'
import type { RecordingData } from '@/domain/packing/recording'
import type { Executor } from '../db/client'
import { cartons, packingCancellations, productionJobs, recordings } from '../db/schema'

const BATCH = 500

type RecordingRow = typeof recordings.$inferInsert

type Owner = { producerId: string; jobId: string; cartonId: string }

const fromRecording = (data: RecordingData, owner: Owner): RecordingRow => ({
  id: data.id,
  ...owner,
  startedAt: new Date(data.startedAt),
  endedAt: new Date(data.endedAt),
  durationMs: data.durationMs,
  bytes: data.bytes,
  sha256: data.sha256,
  container: data.container ?? 'webm',
  path: data.path,
  audio: data.audio,
  deviceName: data.device.name,
  markers: [],
})

const insertBatches = async (executor: Executor, rows: RecordingRow[]): Promise<void> => {
  for (let start = 0; start < rows.length; start += BATCH) await executor.insert(recordings).values(rows.slice(start, start + BATCH))
}

export const backfillRecordings = async (executor: Executor): Promise<{ cartons: number; cancellations: number }> => {
  const known = new Set((await executor.select({ id: recordings.id }).from(recordings)).map(row => row.id))
  const closed = await executor
    .select({
      cartonId: cartons.id,
      jobId: cartons.jobId,
      producerId: productionJobs.producerId,
      closedBy: cartons.closedBy,
      closedStation: cartons.closedStation,
      typedInputs: cartons.typedInputs,
      wrongScans: cartons.wrongScans,
      scanned: cartons.scanned,
      weightGrams: cartons.weightGrams,
      weightCheck: cartons.weightCheck,
      recording: cartons.recording,
    })
    .from(cartons)
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(isNotNull(cartons.recording))
  const cancelled = await executor
    .select({ id: packingCancellations.id, cartonId: cartons.id, jobId: cartons.jobId, producerId: productionJobs.producerId, recording: packingCancellations.recording })
    .from(packingCancellations)
    .innerJoin(cartons, eq(cartons.id, packingCancellations.cartonId))
    .innerJoin(productionJobs, eq(productionJobs.id, cartons.jobId))
    .where(isNotNull(packingCancellations.recording))
  const cartonRows = closed.flatMap(row => {
    if (!row.recording || known.has(row.recording.id)) return []
    known.add(row.recording.id)
    return [
      {
        ...fromRecording(row.recording, { producerId: row.producerId, jobId: row.jobId, cartonId: row.cartonId }),
        packedBy: row.closedBy,
        station: row.closedStation,
        typedInputs: row.typedInputs,
        wrongScans: row.wrongScans,
        scanned: row.scanned,
        weightGrams: row.weightGrams,
        weightCheck: row.weightCheck,
      },
    ]
  })
  const cancellationRows = cancelled.flatMap(row => {
    if (!row.recording || known.has(row.recording.id)) return []
    known.add(row.recording.id)
    return [{ ...fromRecording(row.recording, { producerId: row.producerId, jobId: row.jobId, cartonId: row.cartonId }), weightCheck: row.recording.weight?.check ?? null, cancellationId: row.id }]
  })
  await insertBatches(executor, [...cartonRows, ...cancellationRows])
  return { cartons: cartonRows.length, cancellations: cancellationRows.length }
}
