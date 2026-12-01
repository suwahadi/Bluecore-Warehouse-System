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
