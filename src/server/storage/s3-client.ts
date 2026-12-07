import { Agent as HttpAgent } from 'node:http'
import { Agent as HttpsAgent } from 'node:https'
import { S3Client, S3ServiceException, type S3ClientConfig } from '@aws-sdk/client-s3'
import { AppError } from '@/domain/errors'
import type { S3Settings } from '../config'

export const STORAGE_PREFIX = { recordings: 'rekaman/', evidence: 'surat-jalan/' } as const

export type StoragePrefix = (typeof STORAGE_PREFIX)[keyof typeof STORAGE_PREFIX]

export type S3ClientOptions = { requestHandler?: S3ClientConfig['requestHandler'] }

export type S3Timeouts = { connectionTimeout: number; socketTimeout: number }

const TIMEOUTS: S3Timeouts = { connectionTimeout: 5_000, socketTimeout: 60_000 }

const POOL = { keepAlive: true, maxSockets: 50 }

let sharedAgents: { httpAgent: HttpAgent; httpsAgent: HttpsAgent } | undefined

export const s3RequestOptions = (timeouts: S3Timeouts = TIMEOUTS) => {
  sharedAgents ??= { httpAgent: new HttpAgent(POOL), httpsAgent: new HttpsAgent(POOL) }
  return { ...timeouts, ...sharedAgents }
}

const safeSegment = (segment: string): boolean => segment !== '' && segment !== '.' && segment !== '..'

export const prefixedKey = (prefix: StoragePrefix, key: string): string => {
  if (key.includes('\\') || !key.split('/').every(safeSegment)) throw new AppError('INTERNAL', { message: 'Kunci file tidak valid.' })
  return `${prefix}${key}`
}

export const s3Client = (settings: S3Settings, options: S3ClientOptions = {}): S3Client =>
  new S3Client({
    endpoint: settings.endpoint,
    region: settings.region,
    forcePathStyle: settings.forcePathStyle,
    credentials: { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    requestHandler: options.requestHandler ?? s3RequestOptions(),
  })

export const isNotFound = (error: unknown): boolean => error instanceof S3ServiceException && (error.$metadata.httpStatusCode === 404 || error.name === 'NoSuchKey' || error.name === 'NotFound')

export const nullWhenMissing = async <T>(work: () => Promise<T>): Promise<T | null> => {
  try {
    return await work()
  } catch (error) {
    if (isNotFound(error)) return null
    throw error
  }
}
