import type { CartonStatusKey } from '../packing/next-carton'

export type ClosureCarton = { index: number; status: CartonStatusKey; shipmentId: string | null; station: string | null }

export const REJECTED_LABEL = 'Stiker ini dari PO yang sudah di-reject. Pakai label baru.'
export const DELETED_PO = 'PO ini sudah dihapus Superadmin'

const packingBlocker = (cartons: ClosureCarton[], message: string): string | null => {
  const packing = cartons.filter(carton => carton.status === 'packing')
  if (packing.length === 0) return null
  return `${message} (${packing.map(carton => `Kardus ${carton.index}${carton.station ? ` di ${carton.station}` : ''}`).join(', ')})`
}

export const rejectBlocker = (cartons: ClosureCarton[]): string | null => packingBlocker(cartons, 'Ada kardus yang sedang dipacking. Tunggu sampai sesi packing selesai, lalu reject lagi.')

export const deleteBlocker = (cartons: ClosureCarton[]): string | null => {
  const packing = packingBlocker(cartons, 'Ada kardus yang sedang dipacking. Tunggu sampai sesi packing selesai.')
  if (packing) return packing
  if (cartons.some(carton => carton.status === 'terkirim')) return 'PO ini sudah punya kardus terkirim. Gunakan Reject PO.'
  if (cartons.some(carton => carton.shipmentId !== null)) return 'PO ini ada di surat jalan. Batalkan surat jalannya dulu.'
  return null
}
