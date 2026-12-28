import type { CartonBox } from '@/domain/sources/boxes'
import { logistoCarton, vendorProducts } from '@/domain/sources/logisto'
import { isRawMaterial } from '@/domain/sources/master-po'
import type { ProductOption } from './order-form'

export type CatalogProduct = { ean13: string; name: string; size: string; code: string | null; perBox: number | null; box: CartonBox | null }

const disabledReasonOf = (product: CatalogProduct): string | null => {
  if (isRawMaterial(product.name)) return 'Bahan baku tidak masuk alur kardus.'
  if (product.code === null) return `Kode produk ${product.name} ${product.size} belum ada di daftar Kode Produk.`
  if (product.perBox === null) return `Isi per kardus ${product.name} ${product.size} belum ada di Standar Kardus 03B.`
  return null
}

const optionOf = (listed: CatalogProduct, manufacturerNo: number | null): ProductOption => {
  const own = logistoCarton(manufacturerNo, listed)
  const product = own ? { ...listed, perBox: own.perBox, box: own.box } : listed
  return {
    ean13: product.ean13,
    label: `${product.name} ${product.size} · ${product.ean13}${product.perBox ? ` (isi kardus ${product.perBox} · ${product.box})` : ' (isi kardus belum ada di 03B)'}`,
    name: product.name,
    size: product.size,
    code: product.code,
    perBox: product.perBox,
    box: product.box,
    disabledReason: disabledReasonOf(product),
  }
}

export const productOptions = (catalog: readonly CatalogProduct[], manufacturerNo: number | null, usedEan13: string | null): ProductOption[] => {
  const offered = new Set(vendorProducts(catalog, manufacturerNo).map(product => product.ean13))
  return catalog.filter(product => offered.has(product.ean13) || product.ean13 === usedEan13).map(product => optionOf(product, manufacturerNo))
}

export const perBoxTitle = (box: string | null): string => `Isi per kardus (${box === 'Kardus Logisto' ? 'Logisto' : '03B'})`
