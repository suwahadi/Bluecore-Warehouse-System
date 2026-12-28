import type { RecordingContainer } from '@/domain/packing/recording'

export const RECORDING_RETENTION_DAYS = 90
export const RECORDING_MAX_BYTES = 2 * 1024 ** 3
export const PLAY_URL_SECONDS = 900
export const RECORDING_PAGE_SIZE = 25
export const PENDING_UPLOAD_LIMIT = 200

const DAY_MS = 24 * 60 * 60 * 1000

export const RECORDING_KINDS = ['semua', 'packing', 'dibatalkan', 'manual', 'hold'] as const

export type RecordingKind = (typeof RECORDING_KINDS)[number]

export const RECORDING_STATUSES = ['tersimpan', 'menunggu', 'terlalu-besar', 'tidak-diunggah', 'terhapus'] as const

export type RecordingStatus = (typeof RECORDING_STATUSES)[number]

export type RecordingState = { storageKey: string | null; purgedAt: Date | null; bytes: number; startedAt: Date; heldAt: Date | null; kept: boolean }

export const RECORDING_STATUS_LABEL: Record<RecordingStatus, string> = {
  tersimpan: 'Tersimpan',
  menunggu: 'Menunggu unggahan',
  'terlalu-besar': 'Terlalu besar',
  'tidak-diunggah': 'Tidak diunggah',
  terhapus: 'Terhapus (masa simpan)',
}

const jakartaMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' })

export const recordingKey = (producerCode: string, id: string, startedAt: Date, container: RecordingContainer = 'webm'): string => `${producerCode}/${jakartaMonth.format(startedAt)}/${id}.${container}`

export const recordingMime = (key: string): 'video/mp4' | 'video/webm' => (key.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'video/webm')

export const retentionCutoff = (now: Date): Date => new Date(now.getTime() - RECORDING_RETENTION_DAYS * DAY_MS)

export const retentionExpired = (startedAt: Date, now: Date): boolean => startedAt.getTime() < retentionCutoff(now).getTime()

export const recordingStatus = (state: RecordingState, now: Date): RecordingStatus => {
  if (state.storageKey) return state.purgedAt ? 'terhapus' : 'tersimpan'
  if (state.bytes > RECORDING_MAX_BYTES) return 'terlalu-besar'
  return retentionExpired(state.startedAt, now) && !state.heldAt && !state.kept ? 'tidak-diunggah' : 'menunggu'
}

export const canUpload = (state: RecordingState, now: Date): boolean => !state.purgedAt && recordingStatus(state, now) === 'menunggu'

export const playExpiresAt = (now: Date): string => new Date(now.getTime() + PLAY_URL_SECONDS * 1000).toISOString()

export const appPlayUrl = (recordingId: string): string => `/api/v1/recordings/${recordingId}/file`

export const wibDayBounds = (day: string): { start: Date; end: Date } => {
  const start = new Date(`${day}T00:00:00+07:00`)
  return { start, end: new Date(start.getTime() + DAY_MS) }
}

export type ByteRange = { start: number; end: number }

const RANGE_PATTERN = /^bytes=(\d*)-(\d*)$/

export const parseByteRange = (header: string | null, total: number): ByteRange | 'unsatisfiable' | null => {
  const match = RANGE_PATTERN.exec(header?.trim() ?? '')
  if (!match || (match[1] === '' && match[2] === '')) return null
  const first = match[1] === '' ? null : Number(match[1])
  const last = match[2] === '' ? null : Number(match[2])
  if (first === null) return last === 0 || total === 0 ? 'unsatisfiable' : { start: Math.max(0, total - (last ?? 0)), end: total - 1 }
  if (last !== null && last < first) return null
  if (first >= total) return 'unsatisfiable'
  return { start: first, end: Math.min(last ?? total - 1, total - 1) }
}
