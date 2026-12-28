import type { PoInput, ProductOption } from '@/domain/po/order-form'
import { productOptions } from '@/domain/po/product-options'
import type { PoFormOptions } from '@/server/services/po-service'

export const jakartaToday = (now = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

export const digitsOnly = (text: string): string => text.replace(/\D/g, '')

export const vendorOptions = (options: Pick<PoFormOptions, 'producers' | 'products'>, producerId: string, usedEan13: string | null): ProductOption[] =>
  producerId === '' ? [] : productOptions(options.products, options.producers.find(producer => producer.id === producerId)?.manufacturerNo ?? null, usedEan13)

export const withProducer = (input: PoInput, producerId: string, suggestions: Record<string, string>): PoInput => ({ ...input, producerId, number: suggestions[producerId] ?? '', ean13: '' })
