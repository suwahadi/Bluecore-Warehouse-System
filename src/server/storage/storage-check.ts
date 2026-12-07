import { createHash, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { RECORDING_MAX_BYTES } from '@/domain/recordings/rules'
import type { S3Settings } from '../config'
import { objectUrl } from './media-origin'
import { s3RecordingStore } from './recordings-s3'
import { prefixedKey, STORAGE_PREFIX, type S3ClientOptions } from './s3-client'

export type CheckStepName = 'simpan' | 'ukuran' | 'baca sebagian' | 'baca utuh' | 'tautan bertanda tangan' | 'bucket privat' | 'hapus' | 'ukuran penuh'

export type CheckStep = { name: CheckStepName; ok: boolean; detail: string }

export type CheckReport = { ok: boolean; steps: CheckStep[] }

export type CheckOptions = S3ClientOptions & { fullSize: boolean; fetch?: typeof fetch; sampleBytes?: number; fullBytes?: number }

class CheckFailed extends Error {}

const SAMPLE_BYTES = 4 * 1024 ** 2

const CHUNK_BYTES = 8 * 1024 ** 2

const RANGE = { start: 2, end: 4 }

const FETCH_TIMEOUT_MS = 60_000

const NEEDS_SAVED_SAMPLE = new Set<CheckStepName>(['ukuran', 'baca sebagian', 'baca utuh', 'tautan bertanda tangan', 'bucket privat'])

const UNREACHABLE = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'ECONNRESET', 'EHOSTUNREACH', 'TimeoutError'])

export const storageHint = (code: string | undefined, status: number | undefined): string => {
  if (code === 'SignatureDoesNotMatch') return 'Tanda tangan ditolak. Cek S3_SECRET_ACCESS_KEY, S3_REGION, dan S3_FORCE_PATH_STYLE.'
  if (code === 'PermanentRedirect' || status === 301) return 'Endpoint tidak cocok dengan region bucket. Pakai endpoint region tempat bucket dibuat.'
  if (code === 'AccessDenied' || (status === 403 && (code === undefined || code === 'Unknown' || code === 'Forbidden'))) return 'Akses ditolak. Cek hak kunci ke bucket ini: baca, tulis, hapus, dan daftar isi bucket (di AWS: s3:ListBucket).'
  if (code === 'NoSuchBucket') return 'Bucket tidak ditemukan. Cek S3_BUCKET.'
  if (code === 'InvalidAccessKeyId') return 'Kunci akses tidak dikenal. Cek S3_ACCESS_KEY_ID.'
  if (code !== undefined && UNREACHABLE.has(code)) return 'Server S3 tidak bisa dihubungi. Cek S3_ENDPOINT dan jaringan.'
  return ''
}

type Failure = { code?: string; status?: number; message: string }

const textOf = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined)

const failureOf = (error: unknown): Failure => {
  const value = (error ?? {}) as { name?: string; code?: unknown; message?: string; cause?: { code?: unknown }; errors?: Array<{ code?: unknown }>; $metadata?: { httpStatusCode?: number } }
  const network = textOf(value.code) ?? textOf(value.cause?.code) ?? textOf(value.errors?.[0]?.code)
  const code = network ?? (value.$metadata || value.name === 'TimeoutError' ? value.name : undefined)
  return { code, status: value.$metadata?.httpStatusCode, message: value.message ?? String(error) }
}

const describeFailure = ({ code, status, message }: Failure): string => {
  const what = [code ?? message, status ? `HTTP ${status}` : ''].filter(Boolean).join(', ')
  return [`${what}.`, storageHint(code, status)].filter(Boolean).join(' ')
}

const pattern = (length: number, offset = 0): Uint8Array => Uint8Array.from({ length }, (_, index) => (offset + index) % 251)

function* generated(total: number): Generator<Uint8Array> {
  const chunk = pattern(CHUNK_BYTES - (CHUNK_BYTES % 251))
  for (let sent = 0; sent < total; sent += chunk.byteLength) yield chunk.subarray(0, Math.min(chunk.byteLength, total - sent))
}

const formatBytes = (bytes: number): string => (bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MiB` : `${bytes} byte`)

const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

const responseCode = async (response: Response): Promise<string | undefined> => /<Code>([^<]+)<\/Code>/.exec(await response.text().catch(() => ''))?.[1]

export const checkStorage = async (settings: S3Settings, options: CheckOptions): Promise<CheckReport> => {
  const store = s3RecordingStore({ ...settings, playback: 'direct' }, { requestHandler: options.requestHandler })
  const get = (url: string): Promise<Response> => (options.fetch ?? fetch)(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  const sample = pattern(options.sampleBytes ?? SAMPLE_BYTES)
  const key = `_periksa/${randomUUID()}.webm`
  const steps: CheckStep[] = []
  let saved = false
  const step = async (name: CheckStepName, work: () => Promise<string>): Promise<void> => {
    if (NEEDS_SAVED_SAMPLE.has(name) && !saved) {
      steps.push({ name, ok: false, detail: 'Dilewati karena langkah simpan gagal.' })
      return
    }
    try {
      steps.push({ name, ok: true, detail: await work() })
    } catch (error) {
      steps.push({ name, ok: false, detail: error instanceof CheckFailed ? error.message : describeFailure(failureOf(error)) })
    }
  }
  await step('simpan', async () => {
    await store.put(key, Readable.from([sample]), sample.byteLength)
    saved = true
    return `${formatBytes(sample.byteLength)} terkirim sebagai stream.`
  })
  await step('ukuran', async () => {
    const size = await store.size(key)
    if (size !== sample.byteLength) throw new CheckFailed(size === null ? 'Objek tidak ditemukan sesudah disimpan.' : `Ukuran ${size} byte, seharusnya ${sample.byteLength} byte.`)
    return `Ukuran ${formatBytes(size)} sesuai.`
  })
  await step('baca sebagian', async () => {
    const part = await store.open(key, RANGE)
    if (!part) throw new CheckFailed('Objek tidak ditemukan.')
    const bytes = new Uint8Array(await buffer(part))
    if (sha256(bytes) !== sha256(sample.subarray(RANGE.start, RANGE.end + 1))) throw new CheckFailed(`Isi rentang byte ${RANGE.start}-${RANGE.end} berbeda. Penyedia tidak mendukung Range dengan benar.`)
    return `Rentang byte ${RANGE.start}-${RANGE.end} sesuai.`
  })
  await step('baca utuh', async () => {
    const whole = await store.open(key)
    if (!whole) throw new CheckFailed('Objek tidak ditemukan.')
    if (sha256(new Uint8Array(await buffer(whole))) !== sha256(sample)) throw new CheckFailed('Isi utuh berbeda dengan yang dikirim.')
    return 'Isi utuh sesuai.'
  })
  await step('tautan bertanda tangan', async () => {
    const response = await get((await store.playUrl('periksa', key, new Date())).url)
    if (response.status !== 200) {
      const code = await responseCode(response)
      throw new CheckFailed(describeFailure({ code, status: response.status, message: '' }))
    }
    if (sha256(new Uint8Array(await response.arrayBuffer())) !== sha256(sample)) throw new CheckFailed('Isi dari tautan bertanda tangan berbeda.')
    return 'Tautan bertanda tangan bisa diambil dan isinya sesuai.'
  })
  await step('bucket privat', async () => {
    const response = await get(objectUrl(settings, prefixedKey(STORAGE_PREFIX.recordings, key)))
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) return `Objek tidak bisa dibaca tanpa tanda tangan (HTTP ${response.status}).`
    if (response.ok) throw new CheckFailed('Bucket bisa dibaca publik. Jadikan bucket privat.')
    throw new CheckFailed(`Jawaban tak terduga untuk baca tanpa tanda tangan: HTTP ${response.status}.`)
  })
  await step('hapus', async () => {
    await store.remove(key)
    if ((await store.size(key)) !== null) throw new CheckFailed('Objek uji masih ada sesudah dihapus.')
    return 'Objek uji terhapus.'
  })
  if (options.fullSize) {
    const fullBytes = options.fullBytes ?? RECORDING_MAX_BYTES
    const fullKey = `_periksa/${randomUUID()}-penuh.webm`
    await step('ukuran penuh', async () => {
      try {
        await store.put(fullKey, Readable.from(generated(fullBytes)), fullBytes)
        const size = await store.size(fullKey)
        if (size !== fullBytes) throw new CheckFailed(size === null ? 'Objek besar tidak ditemukan sesudah disimpan.' : `Ukuran objek besar ${size} byte, seharusnya ${fullBytes} byte.`)
        return `${formatBytes(fullBytes)} tersimpan dalam satu unggahan.`
      } finally {
        await store.remove(fullKey).catch(() => undefined)
      }
    })
  }
  return { ok: steps.every(item => item.ok), steps }
}

export const formatCheckReport = (report: CheckReport): string =>
  [...report.steps.map(item => `${item.ok ? 'LULUS' : 'GAGAL'}  ${item.name}  ${item.detail}`), report.ok ? 'Penyedia cocok.' : 'Penyedia belum cocok.'].join('\n')
