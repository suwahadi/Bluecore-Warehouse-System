import { AppError } from '@/domain/errors'
import { isSourceKind, type SourceKind } from '@/domain/sources/versions'
import { idParam } from './api-schemas'

export const pathId = (params: Record<string, string>, key = 'id'): string => {
  const parsed = idParam.safeParse(params[key])
  if (!parsed.success) throw new AppError('NOT_FOUND')
  return parsed.data
}

export const sourceParam = (params: Record<string, string>): SourceKind => {
  const value = params.source ?? ''
  if (!isSourceKind(value)) throw new AppError('NOT_FOUND')
  return value
}

export const versionParam = (params: Record<string, string>): number => {
  const value = params.n ?? ''
  if (!/^[1-9]\d{0,8}$/.test(value)) throw new AppError('NOT_FOUND')
  return Number(value)
}
