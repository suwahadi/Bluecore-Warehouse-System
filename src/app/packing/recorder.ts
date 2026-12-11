import type { RecordingContainer, RecordingMarker } from '@/domain/packing/recording'
import { AUDIO_BITS_PER_SECOND, recordingFormat, VIDEO_BITS_PER_SECOND } from './video-format'

export type CartonRecording = {
  id: string
  startedAt: Date
  mark(text: string): void
  healthy(): boolean
  stop(): Promise<{ blob: Blob; container: RecordingContainer; endedAt: Date; markers: RecordingMarker[] }>
  discard(): void
}

export const startRecording = (stream: MediaStream): CartonRecording => {
  const id = crypto.randomUUID()
  const startedAt = new Date()
  const chunks: Blob[] = []
  const markers: RecordingMarker[] = []
  let broken = stream.getVideoTracks().every(track => track.readyState !== 'live')
  const format = recordingFormat(type => MediaRecorder.isTypeSupported(type), stream.getAudioTracks().length > 0)
  const recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: VIDEO_BITS_PER_SECOND, audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
  recorder.ondataavailable = event => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  recorder.onerror = () => {
    broken = true
  }
  for (const track of stream.getVideoTracks()) track.addEventListener('ended', () => (broken = true))
  recorder.start(1000)
  return {
    id,
    startedAt,
    mark: text => markers.push({ at: Date.now() - startedAt.getTime(), text }),
    healthy: () => !broken && recorder.state === 'recording',
    stop: () =>
      new Promise(resolve => {
        const finish = () => resolve({ blob: new Blob(chunks, { type: `video/${format.container}` }), container: format.container, endedAt: new Date(), markers: [...markers] })
        if (recorder.state === 'inactive') return finish()
        recorder.onstop = finish
        recorder.stop()
      }),
    discard: () => {
      recorder.ondataavailable = null
      if (recorder.state !== 'inactive') recorder.stop()
      chunks.length = 0
    },
  }
}
