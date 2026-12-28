import type { CartonStatusKey } from '../packing/next-carton'

export const SHOWN_STATUSES = ['Baru', 'Sedang diproduksi', 'Siap packing', 'Proses packing', 'Selesai packing', 'Siap jalan', 'Terkirim', 'Terlambat', 'Perlu review'] as const

export type ShownStatus = (typeof SHOWN_STATUSES)[number]

export type InternalStatus = 'Perlu review' | 'Selesai' | 'Siap jalan' | 'Siap kirim' | 'Packing' | 'Picking' | 'Siap picking' | 'Berjalan' | 'Baru'

export type JobSnapshot = { number: string; product: string; variant: string; ean13: string | null; code: string | null; qty: number; issued: string; perBox: number | null; box: string | null }

type StatusInput = { hasJob: boolean; problems: number; changed: boolean; total: number; shipped: number; done: number; packing: number; picked: number; printed: number; batchPrinted: boolean; onShipment: number }

export const internalStatus = (input: StatusInput): InternalStatus => {
  if ((!input.hasJob && input.problems > 0) || input.changed) return 'Perlu review'
  if (input.total > 0 && input.shipped === input.total) return 'Selesai'
  if (input.total > 0 && input.done === input.total) return input.shipped + input.onShipment === input.total ? 'Siap jalan' : 'Siap kirim'
  if (input.done + input.packing > 0) return 'Packing'
  if (input.picked > 0) return 'Picking'
  if (input.printed > 0) return 'Siap picking'
  if (input.batchPrinted) return 'Berjalan'
  return 'Baru'
}

export const isLate = (deadline: string, status: InternalStatus, today: string): boolean => deadline !== '' && deadline < today && status !== 'Selesai'

const SHOWN_BY_STATUS: Record<Exclude<InternalStatus, 'Perlu review'>, ShownStatus> = {
  Baru: 'Baru',
  Berjalan: 'Sedang diproduksi',
  'Siap picking': 'Siap packing',
  Picking: 'Proses packing',
  Packing: 'Proses packing',
  'Siap kirim': 'Selesai packing',
  'Siap jalan': 'Siap jalan',
  Selesai: 'Terkirim',
}

export const shownStatus = (status: InternalStatus, deadline: string, today: string): ShownStatus => {
  if (status === 'Perlu review') return status
  if (isLate(deadline, status, today)) return 'Terlambat'
  return SHOWN_BY_STATUS[status]
}

export const statusTone = (status: ShownStatus): 'done' | 'attention' | 'ready' => {
  if (status === 'Terkirim' || status === 'Selesai packing' || status === 'Siap jalan') return 'done'
  if (status === 'Perlu review' || status === 'Terlambat') return 'attention'
  return 'ready'
}

export const CARTON_STATUS_LABEL = { siap: 'Siap packing', packing: 'Dipacking', selesai: 'Selesai packing', terkirim: 'Terkirim', ditarik: 'Ditarik' } as const satisfies Record<CartonStatusKey, string>

export type CartonStatusLabel = (typeof CARTON_STATUS_LABEL)[CartonStatusKey] | 'Siap jalan'

export const cartonStatusLabel = (status: CartonStatusKey, shipmentId: string | null): CartonStatusLabel => (status === 'selesai' && shipmentId ? 'Siap jalan' : CARTON_STATUS_LABEL[status])

export const cartonTone = (status: CartonStatusLabel): 'done' | 'attention' | 'ready' => {
  if (status === 'Ditarik') return 'attention'
  return status === 'Selesai packing' || status === 'Siap jalan' || status === 'Terkirim' ? 'done' : 'ready'
}

const cartonText = (snapshot: JobSnapshot): string => (snapshot.perBox && snapshot.box ? `${snapshot.perBox} per ${snapshot.box}` : 'belum ada')

export const poChanges = (snapshot: JobSnapshot, current: JobSnapshot): string[] =>
  [
    snapshot.ean13 !== current.ean13 || snapshot.code !== current.code || snapshot.product !== current.product || snapshot.variant !== current.variant ? 'produk' : '',
    snapshot.qty !== current.qty ? `qty ${snapshot.qty} menjadi ${current.qty}` : '',
    cartonText(snapshot) !== cartonText(current) ? `isi ${cartonText(snapshot)} menjadi ${cartonText(current)}` : '',
    snapshot.issued.slice(0, 4) !== current.issued.slice(0, 4) ? 'tahun terbit' : '',
  ].filter(Boolean)
