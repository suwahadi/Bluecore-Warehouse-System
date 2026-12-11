import { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, WEBM, WebMOutputFormat } from 'mediabunny'
import type { RecordingContainer } from '@/domain/packing/recording'

export const FINALIZE_MAX_BYTES = 200 * 1024 ** 2
export const FINALIZE_TIMEOUT_MS = 20_000
const MIN_SIZE_RATIO = 0.95

const outputFormat = (container: RecordingContainer) => (container === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat())

const remux = async (blob: Blob, container: RecordingContainer): Promise<Blob | null> => {
  const input = new Input({ source: new BlobSource(blob), formats: [MP4, WEBM] })
  try {
    const output = new Output({ format: outputFormat(container), target: new BufferTarget() })
    const conversion = await Conversion.init({ input, output, copy: { mode: 'forced' }, showWarnings: false })
    if (!conversion.isValid || conversion.discardedTracks.length > 0) return null
    await conversion.execute()
    return output.target.buffer ? new Blob([output.target.buffer], { type: `video/${container}` }) : null
  } finally {
    input.dispose()
  }
}

export const settleWithin = <T>(work: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<T>(resolve => {
    timer = setTimeout(() => resolve(fallback), ms)
  })
  return Promise.race([work, expired]).finally(() => clearTimeout(timer))
}

const complete = (result: Blob | null, original: Blob): Blob => (result && result.size >= original.size * MIN_SIZE_RATIO ? result : original)

export const finalizeVideo = async (blob: Blob, container: RecordingContainer): Promise<Blob> => {
  if (blob.size > FINALIZE_MAX_BYTES) return blob
  const finished = remux(blob, container).then(
    result => complete(result, blob),
    () => blob,
  )
  return settleWithin(finished, FINALIZE_TIMEOUT_MS, blob)
}
