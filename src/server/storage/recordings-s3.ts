import { Readable } from 'node:stream'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { appPlayUrl, PLAY_URL_SECONDS, playExpiresAt, recordingMime } from '@/domain/recordings/rules'
import type { S3Settings } from '../config'
import type { RecordingStore } from './recordings'
import { nullWhenMissing, prefixedKey, s3Client, STORAGE_PREFIX, type S3ClientOptions } from './s3-client'

export const s3RecordingStore = (settings: S3Settings, options: S3ClientOptions = {}): RecordingStore => {
  const client = s3Client(settings, options)
  const Bucket = settings.bucket
  const Key = (key: string): string => prefixedKey(STORAGE_PREFIX.recordings, key)
  return {
    put: async (key, body, bytes) => {
      const upload = new AbortController()
      body.once('error', () => upload.abort())
      await client.send(new PutObjectCommand({ Bucket, Key: Key(key), Body: body, ContentLength: bytes, ContentType: recordingMime(key) }), { abortSignal: upload.signal })
    },
    open: (key, range) =>
      nullWhenMissing(async () => {
        const output = await client.send(new GetObjectCommand({ Bucket, Key: Key(key), ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) }))
        if (!(output.Body instanceof Readable)) throw new Error('Isi objek rekaman tidak bisa dibaca sebagai stream.')
        return output.Body
      }),
    size: key => nullWhenMissing(async () => (await client.send(new HeadObjectCommand({ Bucket, Key: Key(key) }))).ContentLength ?? 0),
    remove: async key => {
      await client.send(new DeleteObjectCommand({ Bucket, Key: Key(key) }))
    },
    playUrl: async (recordingId, key, now) => ({
      url: settings.playback === 'app' ? appPlayUrl(recordingId) : await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: Key(key), ResponseContentType: recordingMime(key) }), { expiresIn: PLAY_URL_SECONDS, signingDate: now }),
      expiresAt: playExpiresAt(now),
    }),
  }
}
