import type { RecordingData, RecordingMarker } from '@/domain/packing/recording'
import type { WeightConfirmation } from '@/server/services/packing-service'

export type PendingSave = {
  cartonId: string
  openId: string
  blob: Blob
  recording: RecordingData
  sidecar: Record<string, unknown>
  scanned: number
  weightGrams: number
  labelText: string
  weightConfirmation: WeightConfirmation | null
  wrongScans: number
  typedInputs: number
  markers: RecordingMarker[]
}

export const closeRequest = (save: PendingSave) => ({
  openId: save.openId,
  scanned: save.scanned,
  weightGrams: save.weightGrams,
  recording: save.recording,
  labelText: save.labelText,
  weightConfirmation: save.weightConfirmation,
  wrongScans: save.wrongScans,
  typedInputs: save.typedInputs,
  markers: save.markers,
})
