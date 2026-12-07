import { Readable } from 'node:stream'
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, S3ServiceException, type S3ClientConfig } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { PLAY_URL_SECONDS, playExpiresAt } from '@/domain/recordings/rules'
import type { RecordingS3Settings } from '../config'
import type { RecordingStore } from './recordings'

const notFound = (error: unknown): boolean => error instanceof S3ServiceException && (error.$metadata.httpStatusCode === 404 || error.name === 'NoSuchKey' || error.name === 'NotFound')

const orNull = async <T>(work: () => Promise<T>): Promise<T | null> => {
  try {
    return await work()
  } catch (error) {
    if (notFound(error)) return null
    throw error
  }
}

export const s3RecordingStore = (settings: RecordingS3Settings, options: { requestHandler?: S3ClientConfig['requestHandler'] } = {}): RecordingStore => {
  const client = new S3Client({
    endpoint: settings.endpoint,
    region: settings.region,
    forcePathStyle: settings.forcePathStyle,
    credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    ...(options.requestHandler ? { requestHandler: options.requestHandler } : {}),
  })
  const Bucket = settings.bucket
  return {
    put: async (key, body, bytes) => {
      const upload = new AbortController()
      body.once('error', () => upload.abort())
      await client.send(new PutObjectCommand({ Bucket, Key: key, Body: body, ContentLength: bytes, ContentType: 'video/webm' }), { abortSignal: upload.signal })
    },
    open: (key, range) =>
      orNull(async () => {
        const output = await client.send(new GetObjectCommand({ Bucket, Key: key, ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}) }))
        if (!(output.Body instanceof Readable)) throw new Error('Isi objek rekaman tidak bisa dibaca sebagai stream.')
        return output.Body
      }),
    size: key => orNull(async () => (await client.send(new HeadObjectCommand({ Bucket, Key: key }))).ContentLength ?? 0),
    remove: async key => {
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }))
    },
    playUrl: async (_recordingId, key, now) => ({
      url: await getSignedUrl(client, new GetObjectCommand({ Bucket, Key: key, ResponseContentType: 'video/webm' }), { expiresIn: PLAY_URL_SECONDS, signingDate: now }),
      expiresAt: playExpiresAt(now),
    }),
  }
}
