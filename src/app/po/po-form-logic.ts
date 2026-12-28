export const jakartaToday = (now = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

export const digitsOnly = (text: string): string => text.replace(/\D/g, '')
