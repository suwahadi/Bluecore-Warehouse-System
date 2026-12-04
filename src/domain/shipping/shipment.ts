export type ShipmentStatus = 'siap_jalan' | 'terkirim' | 'batal'

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = { siap_jalan: 'Siap jalan', terkirim: 'Terkirim', batal: 'Dibatalkan' }

export type ShipmentCartonState = 'dicetak' | 'diterima' | 'tidak_ikut'

export type ShipmentFile = { id: string; name: string; size: number; at: string; current: boolean }

export type ShipmentRow = {
  id: string
  number: string
  producer: { id: string; code: string; name: string }
  status: ShipmentStatus
  batch: string | null
  poNumbers: string[]
  cartons: { printed: number; delivered: number; open: number }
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
  pos: Array<{ number: string; product: string; variant: string; total: number; cartons: Array<{ id: string; index: number; code: string; state: ShipmentCartonState }> }>
}

export const checkSummary = (detail: ShipmentDetail, checked: ReadonlySet<string>): { checked: number; total: number; missing: string[] } => {
  const open = detail.pos.flatMap(po =>
    po.cartons
      .filter(carton => carton.state === 'dicetak')
      .sort((a, b) => a.index - b.index)
      .map(carton => ({ id: carton.id, label: `Kardus ${carton.index}/${po.total}` })),
  )
  return { checked: open.filter(carton => checked.has(carton.id)).length, total: open.length, missing: open.filter(carton => !checked.has(carton.id)).map(carton => carton.label) }
}

export const printedMessage = (number: string, poCount: number): string => `Surat jalan ${number} siap dicetak: ${poCount} PO, 2 lembar (Asli – Penerima, Arsip – Pengirim).`

export const deliveredMessage = (delivered: number, returned: number): string =>
  `${delivered} kardus tercatat Terkirim.${returned > 0 ? ` ${returned} kardus kembali Selesai packing.` : ''}`
