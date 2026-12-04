export const MAX_SUGGESTED_MANUFACTURER = 88

export const nextManufacturerNo = (used: readonly (number | null)[]): number | null => {
  const next = used.reduce<number>((highest, value) => (value !== null && value > highest ? value : highest), 0) + 1
  return next <= MAX_SUGGESTED_MANUFACTURER ? next : null
}

export const producerCodeInput = (text: string): string =>
  text
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4)

export const accountsLabel = (admins: number, staff: number): string => `${admins} admin · ${staff} staf`

export const manufacturerHint = (value: string, list: readonly { m: number; name: string }[]): string | null => {
  if (!/^\d+$/.test(value.trim())) return null
  const number = Number(value.trim())
  if (number < 1) return null
  const match = list.find(item => item.m === number)
  return match ? `Di daftar Kode Manufacturer: ${match.name}` : 'Belum ada di daftar Kode Manufacturer.'
}

export type HistoryAction = 'producer.created' | 'producer.updated' | 'shipping.sender_updated' | 'shipping.recipient_updated'

export const HISTORY_ACTIONS: readonly HistoryAction[] = ['producer.created', 'producer.updated', 'shipping.sender_updated', 'shipping.recipient_updated']

export type ProducerHistoryEvent = {
  action: HistoryAction
  producerName: string | null
  producerCode: string | null
  changedKeys: readonly string[]
  recipientName: string | null
}

const FIELD_LABELS: ReadonlyArray<[string, string]> = [
  ['name', 'nama'],
  ['code', 'kode'],
  ['manufacturerNo', 'nomor manufacturer'],
  ['labelName', 'nama label'],
  ['status', 'status'],
  ['barcodeBlock', 'blok ID barcode'],
]

export const historyChange = (event: ProducerHistoryEvent): string => {
  const name = event.producerName ?? '—'
  switch (event.action) {
    case 'producer.created':
      return `Tambah ${name} (${event.producerCode ?? '—'})`
    case 'producer.updated': {
      const fields = FIELD_LABELS.filter(([key]) => event.changedKeys.includes(key)).map(([, label]) => label)
      return fields.length ? `Ubah ${name}: ${fields.join(', ')}` : `Ubah ${name}`
    }
    case 'shipping.sender_updated':
      return `Ubah alamat/telp ${name}`
    case 'shipping.recipient_updated':
      return `Ubah penerima surat jalan (${event.recipientName ?? '—'})`
  }
}

export const historyTime = (iso: string): string =>
  new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
