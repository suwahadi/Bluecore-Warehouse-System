import { CARTON_FILTER_LABEL, type CartonFilter } from '@/domain/po/carton-filter'

type ChipKey = 'berat' | 'produsen' | 'status' | 'po'

export const cartonQuery = (filter: CartonFilter): string => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(filter)) if (value) params.set(key, value)
  const text = params.toString()
  return text ? `?${text}` : ''
}

export const cartonFilterChips = ({ berat, produsen, status, po }: CartonFilter, producerName: string): Array<{ key: ChipKey; label: string }> => [
  ...(berat ? [{ key: 'berat' as const, label: berat === 'menyimpang' ? 'Berat menyimpang' : 'Berat ditulis manual' }] : []),
  ...(produsen ? [{ key: 'produsen' as const, label: `Produsen: ${producerName}` }] : []),
  ...(status ? [{ key: 'status' as const, label: `Status: ${CARTON_FILTER_LABEL[status]}` }] : []),
  ...(po ? [{ key: 'po' as const, label: `PO: ${po}` }] : []),
]
