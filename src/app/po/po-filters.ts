import type { SheetSort } from '@/components/workspace/data-sheet-logic'
import type { PoListItem } from '@/server/services/po-service'
import type { StoredPo } from '@/server/services/stored-po-service'

export type PoFilters = { producerId: string; deadline: string; status: string }

export const PO_DEFAULT_HIDDEN = ['planned', 'sku', 'left']

export const PO_SORTS = [
  { value: 'no-asc', label: 'Urut: nomor PO', superadminOnly: false },
  { value: 'deadline-asc', label: 'Urut: deadline terdekat', superadminOnly: false },
  { value: 'producer-asc', label: 'Urut: produsen', superadminOnly: true },
] as const

export const sortFromValue = (value: string): SheetSort => {
  const at = value.lastIndexOf('-')
  return { key: value.slice(0, at), direction: value.slice(at + 1) === 'desc' ? 'desc' : 'asc' }
}

export const filterPos = (items: PoListItem[], filters: PoFilters): PoListItem[] =>
  items.filter(item => (!filters.producerId || item.producer.id === filters.producerId) && (!filters.deadline || item.deadline === filters.deadline) && (!filters.status || item.status === filters.status))

const count = (value: number): string => value.toLocaleString('id-ID')

export const poTotals = (items: PoListItem[]): string => {
  const qty = items.reduce((sum, item) => sum + item.qty, 0)
  const cartons = items.reduce((sum, item) => sum + item.cartons.total, 0)
  const partial = items.filter(item => item.cartons.rest > 0).length
  return `${count(qty)} pcs · ${count(cartons)} kardus${partial > 0 ? ` (${count(partial)} tidak penuh)` : ''}`
}

export const poSearchText = (item: PoListItem): string => `${item.number} ${item.product} ${item.variant} ${item.code ?? ''} ${item.ean13 ?? ''} ${item.producer.name}`

export const storedSearchText = (row: StoredPo): string => [row.number, row.product, row.variant, row.producer.name, ...row.shipments].join(' ')

const chipDate = (deadline: string): string => new Date(`${deadline}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

export const poFilterChips = (input: { producerName: string; deadline: string; status: string }): Array<{ key: 'producer' | 'deadline' | 'status'; label: string }> => [
  ...(input.producerName ? [{ key: 'producer' as const, label: `Produsen: ${input.producerName}` }] : []),
  ...(input.deadline ? [{ key: 'deadline' as const, label: `Deadline: ${chipDate(input.deadline)}` }] : []),
  ...(input.status ? [{ key: 'status' as const, label: `Status: ${input.status}` }] : []),
]
