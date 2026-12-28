import { AppError } from '@/domain/errors'

type MysqlError = { code?: string; errno?: number; sqlMessage?: string; message?: string; cause?: unknown }

const driverError = (error: unknown, code: string): MysqlError | null => {
  let current: unknown = error
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const candidate = current as MysqlError
    if (candidate.code === code) return candidate
    current = candidate.cause
  }
  return null
}

export const isDeadlock = (error: unknown): boolean => driverError(error, 'ER_LOCK_DEADLOCK') !== null

export const duplicateIndex = (error: unknown): string | null => {
  const found = driverError(error, 'ER_DUP_ENTRY')
  if (!found) return null
  const text = found.sqlMessage ?? found.message ?? ''
  return /for key '(?:[^.']+\.)?([^']+)'/.exec(text)?.[1] ?? ''
}

export const rethrowDuplicate = (error: unknown, fieldsByIndex: Record<string, [field: string, message: string]>): never => {
  const index = duplicateIndex(error)
  if (index === null) throw error
  const match = fieldsByIndex[index]
  throw new AppError('DUPLICATE', match ? { message: match[1], fields: { [match[0]]: match[1] } } : {})
}
