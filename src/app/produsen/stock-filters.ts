import type { StockRow } from '@/domain/producer/stock'

export const stockSearchText = (row: StockRow): string => [row.product, row.variant, row.ean13 ?? '', row.producer].join(' ')

export const initialProducerOf = (param: string | undefined, producers: ReadonlyArray<{ id: string }>): string => (param && producers.some(producer => producer.id === param) ? param : '')

export const stockFilter =
  (producerId: string, status: string) =>
  (row: StockRow): boolean =>
    (producerId === '' || row.producerId === producerId) && (status === '' || row.status === status)

export const stockFilterChips = (input: { producerName: string; status: string }): Array<{ key: 'producer' | 'status'; label: string }> => [
  ...(input.producerName ? [{ key: 'producer' as const, label: `Produsen: ${input.producerName}` }] : []),
  ...(input.status ? [{ key: 'status' as const, label: `Status: ${input.status}` }] : []),
]
