import { AppError } from './errors'

export const STATION_MAX_NUMBER = 99

const STATION_CODE = /^ST-(\d{2})$/

export const formatStationCode = (number: number): string => {
  if (!Number.isInteger(number) || number < 1 || number > STATION_MAX_NUMBER) {
    throw new AppError('VALIDATION_FAILED', { message: 'Nomor stasiun sudah mencapai batas 99.' })
  }
  return `ST-${String(number).padStart(2, '0')}`
}

export const stationNumber = (code: string): number | null => {
  const match = STATION_CODE.exec(code)
  return match ? Number(match[1]) : null
}

export const nextStationCode = (existingCodes: readonly string[]): string =>
  formatStationCode(existingCodes.reduce((max, code) => Math.max(max, stationNumber(code) ?? 0), 0) + 1)
