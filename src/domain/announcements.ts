import type { Role } from './roles'

export const ANNOUNCEMENT_MAX = 300

export const ANNOUNCEMENT_DAYS = 7

export const ANNOUNCEMENT_MAX_DAYS = 90

export const ANNOUNCEMENT_LIST_LIMIT = 50

export type AnnouncementAudience = 'admin' | 'staff'

export type AnnouncementView = {
  id: string
  audience: AnnouncementAudience
  text: string
  until: string
  at: string
  by: string
  producers: Array<{ id: string; name: string }>
}

const DAY_MS = 86_400_000

const jakartaFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' })

export const jakartaDay = (now: Date): string => jakartaFormat.format(now)

export const defaultUntil = (now: Date): string => jakartaDay(new Date(now.getTime() + ANNOUNCEMENT_DAYS * DAY_MS))

export const latestUntil = (today: string): string => new Date(Date.parse(`${today}T00:00:00Z`) + ANNOUNCEMENT_MAX_DAYS * DAY_MS).toISOString().slice(0, 10)

export const audienceOf = (role: Role): AnnouncementAudience | null => {
  if (role === 'superadmin') return 'admin'
  if (role === 'admin') return 'staff'
  return null
}

const isCalendarDay = (value: string): boolean => {
  const day = new Date(`${value}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
}

export const announcementError = (input: { text: string; until: string; producerCount: number }, today: string): string => {
  if (input.producerCount === 0) return 'Pilih produsen tujuan.'
  const text = input.text.trim()
  if (!text) return 'Isi pengumuman wajib diisi.'
  if (text.length > ANNOUNCEMENT_MAX) return `Isi pengumuman maksimal ${ANNOUNCEMENT_MAX} karakter.`
  if (!isCalendarDay(input.until) || input.until < today) return 'Tanggal "Berlaku sampai" harus hari ini atau setelahnya.'
  if (input.until > latestUntil(today)) return `Tanggal "Berlaku sampai" paling lama ${ANNOUNCEMENT_MAX_DAYS} hari dari hari ini.`
  return ''
}

export const isCurrent = (item: Pick<AnnouncementView, 'until'>, today: string): boolean => item.until >= today

export const currentOf = <T extends Pick<AnnouncementView, 'until'>>(items: readonly T[], today: string): T[] => items.filter(item => isCurrent(item, today))

export const targetsText = (producers: ReadonlyArray<{ name: string }>, total: number): string => (total > 0 && producers.length === total ? 'semua produsen' : producers.map(producer => producer.name).join(', '))
