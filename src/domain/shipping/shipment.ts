import type { CartonStatusKey } from '../packing/next-carton'

export type ShipmentStatus = 'siap_jalan' | 'terkirim' | 'batal'

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = { siap_jalan: 'Siap jalan', terkirim: 'Terkirim', batal: 'Dibatalkan' }

export type StoredCartonState = 'dicetak' | 'diterima' | 'tidak_ikut'

export type ShipmentCartonState = StoredCartonState | 'ditarik'

export const ALL_WITHDRAWN = 'Semua kardus di surat jalan ini ditarik karena PO-nya di-reject. Batalkan surat jalannya.'

export const WITHDRAWN_DETAIL = 'Ditarik, PO di-reject'

export const shownCartonState = (shipment: ShipmentStatus, state: StoredCartonState, carton: CartonStatusKey): ShipmentCartonState => (shipment !== 'batal' && state === 'dicetak' && carton === 'ditarik' ? 'ditarik' : state)

export type ShipmentFile = { id: string; name: string; size: number; at: string; current: boolean }

export type ShipmentRow = {
  id: string
  number: string
  producer: { id: string; code: string; name: string }
  status: ShipmentStatus
  batch: string | null
  poNumbers: string[]
  cartons: { printed: number; delivered: number; open: number; withdrawn: number }
  printed: { at: string; by: string; note: string | null }
  delivered: { at: string; by: string; note: string | null } | null
  cancelled: { at: string; by: string; reason: string } | null
  files: ShipmentFile[]
  reprint: { id: string; status: 'menunggu' | 'disetujui' } | null
  version: number
}

export type ShipmentDetail = {
  id: string
  number: string
  batch: string | null
  status: ShipmentStatus
  version: number
  files: ShipmentFile[]
  pos: Array<{ number: string; product: string; variant: string; total: number; cartons: Array<{ id: string; index: number; code: string; state: ShipmentCartonState; pcs: number }> }>
}

export const printedMessage = (number: string, poCount: number): string => `Surat jalan ${number} siap dicetak: ${poCount} PO, 2 lembar (Asli – Penerima, Arsip – Pengirim).`

export const deliveredMessage = (delivered: number, returned: number): string =>
  `${delivered} kardus tercatat Terkirim.${returned > 0 ? ` ${returned} kardus kembali Selesai packing.` : ''}`
