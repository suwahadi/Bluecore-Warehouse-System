import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { EVIDENCE_MIME, type EvidenceKind } from '@/domain/shipping/evidence'
import type { S3Settings } from '../config'
import type { EvidenceStore } from './evidence'
import { nullWhenMissing, prefixedKey, s3Client, STORAGE_PREFIX, type S3ClientOptions } from './s3-client'

const contentType = (relativePath: string): string => {
  const extension = relativePath.slice(relativePath.lastIndexOf('.') + 1).toLowerCase()
  return Object.hasOwn(EVIDENCE_MIME, extension) ? EVIDENCE_MIME[extension as EvidenceKind] : 'application/octet-stream'
}

export const s3EvidenceStore = (settings: S3Settings, options: S3ClientOptions = {}): EvidenceStore => {
  const client = s3Client(settings, options)
  const Bucket = settings.bucket
  const Key = (relativePath: string): string => prefixedKey(STORAGE_PREFIX.evidence, relativePath)
  return {
    write: async (relativePath, bytes) => {
      await client.send(new PutObjectCommand({ Bucket, Key: Key(relativePath), Body: bytes, ContentLength: bytes.byteLength, ContentType: contentType(relativePath) }))
    },
    read: relativePath =>
      nullWhenMissing(async () => {
        const output = await client.send(new GetObjectCommand({ Bucket, Key: Key(relativePath) }))
        if (!output.Body) throw new Error('Isi objek surat jalan tidak bisa dibaca.')
        return output.Body.transformToByteArray()
      }),
    size: relativePath => nullWhenMissing(async () => (await client.send(new HeadObjectCommand({ Bucket, Key: Key(relativePath) }))).ContentLength ?? 0),
    remove: async relativePath => {
      await client.send(new DeleteObjectCommand({ Bucket, Key: Key(relativePath) }))
    },
  }
}
