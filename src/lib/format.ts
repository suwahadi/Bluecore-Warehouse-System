const lastLoginFormat = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Jakarta',
})

export const initials = (name: string): string =>
  name
    .split(' ')
    .slice(0, 2)
    .map(word => word.charAt(0))
    .join('')

export const formatLastLogin = (iso: string | null): string => (iso ? `Login terakhir ${lastLoginFormat.format(new Date(iso))}` : 'Belum pernah login')

export const formatDateTime = (value: string | Date): string => lastLoginFormat.format(new Date(value))

const dayFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' })

export const formatDay = (date: string): string => (date ? dayFormat.format(new Date(`${date}T00:00:00+07:00`)) : '—')

const shipmentTimeFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const deliveryTimeFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const partsOf = (format: Intl.DateTimeFormat, iso: string): Record<string, string> => Object.fromEntries(format.formatToParts(new Date(iso)).map(part => [part.type, part.value]))

export const formatShipmentTime = (iso: string): string => {
  const parts = partsOf(shipmentTimeFormat, iso)
  return `${parts.day} ${parts.month}, ${parts.hour}.${parts.minute}`
}

export const formatDeliveryTime = (iso: string): string => {
  const parts = partsOf(deliveryTimeFormat, iso)
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}.${parts.minute}`
}

const megabyteFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 })

export const formatFileSize = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${megabyteFormat.format(bytes / (1024 * 1024))} MB`)

const countFormat = new Intl.NumberFormat('id-ID')

export const formatCount = (value: number): string => countFormat.format(value)
