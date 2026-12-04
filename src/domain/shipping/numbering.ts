const periodFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' })

const batchDateFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric' })

export const NO_BATCH_LABEL = 'Tanpa tanggal terbit'

export const shipmentPeriod = (now: Date): string => periodFormat.format(now)

export const shipmentNumber = (code: string, period: string, seq: number): string => {
  const [year, month] = period.split('-')
  return `SJ/${code}/${month}-${year}/${String(seq).padStart(3, '0')}`
}

export const batchLabel = (issued: string, producerIssued: readonly string[]): string | null => {
  if (!issued) return null
  const dates = [...new Set(producerIssued.filter(Boolean))].sort()
  const position = dates.indexOf(issued) + 1
  return `Batch ${position > 0 ? position : '?'} · ${batchDateFormat.format(new Date(`${issued}T00:00:00+07:00`))}`
}
