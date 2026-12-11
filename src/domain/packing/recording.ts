import type { WeightCheckKind } from './weight'

export type RecordingWeight = { check: WeightCheckKind; labelGrams: number | null; diffGrams: number | null; confirmedAt: string | null }

export type RecordingMarker = { at: number; text: string }

export const MARKER_LIMIT = 500
export const MARKER_TEXT_MAX = 160

export const normalizeMarkers = (markers: RecordingMarker[]): RecordingMarker[] => {
  const cleaned = markers.map(marker => ({ at: Math.max(0, Math.round(marker.at)), text: marker.text.slice(0, MARKER_TEXT_MAX) }))
  if (cleaned.length <= MARKER_LIMIT) return cleaned
  return [...cleaned.slice(0, MARKER_LIMIT / 2), ...cleaned.slice(-MARKER_LIMIT / 2)]
}

export const RECORDING_CONTAINERS = ['webm', 'mp4'] as const

export type RecordingContainer = (typeof RECORDING_CONTAINERS)[number]

export type RecordingData = {
  id: string
  path: string
  container?: RecordingContainer
  bytes: number
  durationMs: number
  sha256: string
  startedAt: string
  endedAt: string
  audio: boolean
  device: { id: string; name: string }
  weight?: RecordingWeight
}

const jakartaDate = (date: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type RecordingName = { number: string; index: number; ean13: string }

export type RecordingCarton = RecordingName & { code: string }

const recordingBaseName = ({ number, index, ean13 }: RecordingName): string => [number.replace(/[^A-Za-z0-9.]+/g, '_'), String(index).padStart(3, '0'), ...(ean13 ? [ean13] : [])].join('-')

export const recordingPath = (name: RecordingName, startedAt: Date, container: RecordingContainer, copy = 1): string =>
  `${jakartaDate(startedAt)}/${recordingBaseName(name)}${copy > 1 ? `-${copy}` : ''}.${container}`

export const legacyRecordingPath = (code: string, id: string, startedAt: Date, container: RecordingContainer = 'webm'): string => `${jakartaDate(startedAt)}/Packing_${code}_${id}.${container}`

const COPY_SUFFIX = /^(?:-(?:[2-9]|[1-9]\d+))?$/

const namedPathMatches = (path: string, carton: RecordingCarton, startedAt: Date, container: RecordingContainer): boolean => {
  const base = recordingPath(carton, startedAt, container).slice(0, -`.${container}`.length)
  const extension = `.${container}`
  return path.startsWith(base) && path.endsWith(extension) && COPY_SUFFIX.test(path.slice(base.length, path.length - extension.length))
}

const pathMatches = (data: RecordingData, carton: RecordingCarton, startedAt: Date): boolean => {
  const container = data.container ?? 'webm'
  return data.path === legacyRecordingPath(carton.code, data.id, startedAt, container) || namedPathMatches(data.path, carton, startedAt, container)
}

export const recordingProblem = (data: RecordingData, carton: RecordingCarton): string | null => {
  const started = new Date(data.startedAt)
  const ended = new Date(data.endedAt)
  const valid =
    UUID.test(data.id) &&
    !Number.isNaN(started.getTime()) &&
    !Number.isNaN(ended.getTime()) &&
    started.getTime() <= ended.getTime() &&
    pathMatches(data, carton, started) &&
    data.bytes > 0 &&
    data.durationMs > 0 &&
    /^[0-9a-f]{64}$/.test(data.sha256) &&
    data.device.id.trim() !== '' &&
    data.device.name.trim() !== ''
  return valid ? null : 'Rekaman belum tersimpan.'
}

export const recordingSidecar = (input: {
  recording: RecordingData
  carton: { code: string; number: string; index: number; total: number; bn: string; ed: string }
  packer: string
  station: string
  weightGrams: number
  scanned: number
  markers: Array<{ at: number; text: string }>
}): Record<string, unknown> => ({
  code: input.carton.code,
  number: input.carton.number,
  carton: input.carton.index,
  total: input.carton.total,
  bn: input.carton.bn,
  ed: input.carton.ed,
  packer: input.packer,
  station: input.station,
  weightGrams: input.weightGrams,
  scanned: input.scanned,
  file: input.recording.path,
  bytes: input.recording.bytes,
  durationMs: input.recording.durationMs,
  sha256: input.recording.sha256,
  startedAt: input.recording.startedAt,
  endedAt: input.recording.endedAt,
  audio: input.recording.audio,
  device: input.recording.device,
  markers: input.markers,
})
