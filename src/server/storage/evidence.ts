import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '@/domain/errors'
import { config } from '../config'
import { s3EvidenceStore } from './evidence-s3'
import { resolveInside } from './paths'

export type EvidenceStore = {
  write(relativePath: string, bytes: Uint8Array): Promise<void>
  read(relativePath: string): Promise<Uint8Array | null>
  size(relativePath: string): Promise<number | null>
  remove(relativePath: string): Promise<void>
}

const insideRoot = (root: string, relativePath: string): string => {
  const resolved = resolveInside(root, relativePath)
  if (!resolved) throw new AppError('INTERNAL', { message: 'Path file surat jalan tidak valid.' })
  return resolved
}

const missing = (error: unknown): boolean => typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ENOENT'

export const diskEvidenceStore = (root: string): EvidenceStore => {
  const base = path.resolve(root)
  return {
    write: async (relativePath, bytes) => {
      const target = insideRoot(base, relativePath)
      const part = `${target}.part`
      await mkdir(path.dirname(target), { recursive: true })
      try {
        await writeFile(part, bytes, { flag: 'wx' })
        await rename(part, target)
      } catch (error) {
        await rm(part, { force: true })
        throw error
      }
    },
    read: async relativePath => {
      const target = insideRoot(base, relativePath)
      try {
        return new Uint8Array(await readFile(target))
      } catch (error) {
        if (missing(error)) return null
        throw error
      }
    },
    size: async relativePath => {
      const target = insideRoot(base, relativePath)
      try {
        return (await stat(target)).size
      } catch (error) {
        if (missing(error)) return null
        throw error
      }
    },
    remove: async relativePath => {
      await rm(insideRoot(base, relativePath), { force: true })
    },
  }
}

export const evidenceStore = (): EvidenceStore => {
  const settings = config()
  if (settings.storageDriver === 's3') {
    if (!settings.s3) throw new AppError('INTERNAL', { message: 'Isian S3_* belum lengkap.' })
    return s3EvidenceStore(settings.s3)
  }
  const root = settings.suratJalanDir
  if (!root) throw new AppError('INTERNAL', { message: 'Folder file surat jalan belum diatur. Isi SURAT_JALAN_DIR di .env.' })
  return diskEvidenceStore(root)
}
