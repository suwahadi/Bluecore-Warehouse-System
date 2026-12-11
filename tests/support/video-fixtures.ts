import { ALL_FORMATS, BlobSource, BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedPacketSink, EncodedVideoPacketSource, Input, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny'

const FRAMES = 90
const FPS = 30

const recorded = async (format: WebMOutputFormat | Mp4OutputFormat, type: string): Promise<Blob> => {
  const output = new Output({ format, target: new BufferTarget() })
  const video = new EncodedVideoPacketSource('vp9')
  const audio = new EncodedAudioPacketSource('opus')
  output.addVideoTrack(video)
  output.addAudioTrack(audio)
  await output.start()
  for (let frame = 0; frame < FRAMES; frame += 1) {
    const videoMeta = frame === 0 ? { decoderConfig: { codec: 'vp09.00.10.08', codedWidth: 64, codedHeight: 48 } } : undefined
    const audioMeta = frame === 0 ? { decoderConfig: { codec: 'opus', sampleRate: 48000, numberOfChannels: 1 } } : undefined
    await video.add(new EncodedPacket(new Uint8Array(200).fill(frame), frame % FPS === 0 ? 'key' : 'delta', frame / FPS, 1 / FPS), videoMeta)
    await audio.add(new EncodedPacket(new Uint8Array(40).fill(frame), 'key', frame * 0.02 + 0.016, 0.02), audioMeta)
  }
  await output.finalize()
  return new Blob([output.target.buffer ?? new ArrayBuffer(0)], { type })
}

export const webmWithoutIndex = (): Promise<Blob> => recorded(new WebMOutputFormat({ appendOnly: true }), 'video/webm')

export const fragmentedMp4 = (): Promise<Blob> => recorded(new Mp4OutputFormat({ fastStart: 'fragmented' }), 'video/mp4')

export const bytesOf = async (blob: Blob): Promise<Buffer> => Buffer.from(await blob.arrayBuffer())

export const withBrokenFragment = async (blob: Blob): Promise<Blob> => {
  const bytes = await bytesOf(blob)
  const fragments: number[] = []
  for (let at = bytes.indexOf('moof'); at >= 0; at = bytes.indexOf('moof', at + 1)) fragments.push(at)
  bytes.write('zzzz', fragments[Math.floor(fragments.length / 2)] ?? 0, 'latin1')
  return new Blob([new Uint8Array(bytes)], { type: blob.type })
}

export const offsetOf = (bytes: Buffer, hex: string, end = bytes.length): number => bytes.subarray(0, end).indexOf(Buffer.from(hex, 'hex'))

export const packetsOf = async (blob: Blob): Promise<string[]> => {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  try {
    const summary: string[] = []
    for (const track of await input.getTracks()) {
      const sink = new EncodedPacketSink(track)
      let count = 0
      let first: number | null = null
      for await (const packet of sink.packets()) {
        first ??= packet.timestamp
        count += 1
      }
      summary.push(`${track.type}:${track.codec}:${count}@${first?.toFixed(3)}`)
    }
    return summary
  } finally {
    input.dispose()
  }
}
