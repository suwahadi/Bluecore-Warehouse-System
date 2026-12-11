import type { RecordingContainer } from '@/domain/packing/recording'

export const VIDEO_BITS_PER_SECOND = 1_000_000
export const AUDIO_BITS_PER_SECOND = 64_000

export type RecordingFormat = { mimeType: string; container: RecordingContainer }

const WITH_AUDIO: RecordingFormat[] = [
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', container: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9,opus', container: 'webm' },
]

const VIDEO_ONLY: RecordingFormat[] = [
  { mimeType: 'video/mp4;codecs=avc1', container: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9', container: 'webm' },
]

const BROWSER_DEFAULT: RecordingFormat = { mimeType: 'video/webm', container: 'webm' }

export const recordingFormat = (isTypeSupported: (type: string) => boolean, hasAudio: boolean): RecordingFormat =>
  (hasAudio ? WITH_AUDIO : VIDEO_ONLY).find(format => isTypeSupported(format.mimeType)) ?? BROWSER_DEFAULT
