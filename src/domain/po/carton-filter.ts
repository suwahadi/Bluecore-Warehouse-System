import { CARTON_STATUS_LABEL } from './status'

export const CARTON_FILTER_STATUSES = ['siap', 'packing', 'selesai', 'siap-jalan', 'terkirim', 'ditarik'] as const

export type CartonFilterStatus = (typeof CARTON_FILTER_STATUSES)[number]

export const CARTON_FILTER_WEIGHTS = ['menyimpang', 'manual'] as const

export type CartonFilterWeight = (typeof CARTON_FILTER_WEIGHTS)[number]

export const CARTON_FILTER_LABEL: Record<CartonFilterStatus, string> = { ...CARTON_STATUS_LABEL, 'siap-jalan': 'Siap jalan' }

export type CartonFilter = { cari?: string; produsen?: string; po?: string; status?: CartonFilterStatus; berat?: CartonFilterWeight }
