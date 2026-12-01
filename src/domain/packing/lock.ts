export const LOCK_MINUTES = 20

export const ADMIN_STATION = 'ST-ADMIN'

export const lockHeld = (seenAt: Date, now: Date): boolean => now.getTime() - seenAt.getTime() < LOCK_MINUTES * 60_000

export const stationLabel = (code: string): string => `STASIUN ${code.replace(/^ST-/, '')}`
