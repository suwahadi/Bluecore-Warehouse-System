import { BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, WEBM, WebMOutputFormat } from 'mediabunny'
import type { RecordingContainer } from '@/domain/packing/recording'

export const FINALIZE_MAX_BYTES = 512 * 1024 ** 2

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

export const finalizeVideo = async (blob: Blob, container: RecordingContainer): Promise<Blob> => {
  if (blob.size > FINALIZE_MAX_BYTES) return blob
  return (await remux(blob, container).catch(() => null)) ?? blob
}
