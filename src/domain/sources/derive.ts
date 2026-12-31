import { boxNameIn, boxNameOf, type CartonBox } from './boxes'
import { ean13From, normalizeName, normalizeSize } from './cells'
import type { SourceProduct } from './ean'
import { packedSize, type CartonRow } from './karton'
import type { Manufacturer, ProductCode } from './kode'
import { logistoCarton, makerNoOf, vendorProducts } from './logisto'
import type { ProducerRef, StoredOrder } from './types'

export type ActiveSources = { orders: StoredOrder[]; products: SourceProduct[]; codes: ProductCode[]; manufacturers: Manufacturer[]; cartons: CartonRow[] }

export type DerivedProduct = SourceProduct & { code: string | null; carton: { package: string; perBox: number; box: CartonBox; weightGrams: number | null } | null }

export type DerivedOrder = StoredOrder & { ean13: string | null; code: string | null; perBox: number | null; box: CartonBox | null; cartonWeightGrams: number | null; issues: string[] }

export type DerivedCarton = CartonRow & { codes: string[] }

export type DerivedMaster = { products: DerivedProduct[]; cartons: DerivedCarton[]; orders: DerivedOrder[]; warnings: string[]; boxMismatches: string[] }

export type DeriveProducer = ProducerRef & { manufacturerNo: number | null }

const NAME_ALIASES: Record<string, string> = { 'peletikanhias|55gr': 'peletikanhiaskeciloriginal' }

const codeIndex = (codes: ProductCode[]): Map<string, string | null> => {
  const index = new Map<string, string | null>()
  for (const { code, name } of codes) {
    const key = normalizeName(name)
    index.set(key, index.has(key) && index.get(key) !== code ? null : code)
  }
  return index
}

type ProductIndex = { byEan: ReadonlyMap<string, DerivedProduct>; bySize: ReadonlyMap<string, DerivedProduct[]> }

const indexByEan = (products: DerivedProduct[]): ProductIndex['byEan'] => {
  const byEan = new Map<string, DerivedProduct>()
  for (const product of products) if (product.ean13 && !byEan.has(product.ean13)) byEan.set(product.ean13, product)
  return byEan
}

const indexBySize = (products: DerivedProduct[]): ProductIndex['bySize'] => {
  const bySize = new Map<string, DerivedProduct[]>()
  for (const product of products) {
    const size = normalizeSize(product.size)
    const group = bySize.get(size)
    if (group) group.push(product)
    else bySize.set(size, [product])
  }
  return bySize
}

const findProduct = (order: StoredOrder, index: ProductIndex, codeFor: (name: string) => string | null): DerivedProduct | null => {
  const chosen = order.ean13 ? index.byEan.get(order.ean13) : undefined
  if (chosen) return chosen
  const ean = ean13From(order.sku)
  const byEan = ean ? index.byEan.get(ean) : undefined
  if (byEan) return byEan
  const written = order.ean13 ?? ean
  const size = normalizeSize(order.variant)
  const sameSize = (index.bySize.get(size) ?? []).filter(product => !written || makerNoOf(product.ean13) === makerNoOf(written))
  const sku = order.sku.trim().toUpperCase()
  if (sku) {
    const firstToken = sku.split(/[\s_./-]/)[0]
    const bySku = sameSize.filter(product => product.code !== null && (product.code === sku || product.code === firstToken))
    if (bySku.length === 1) return bySku[0] ?? null
  }
  const name = normalizeName(order.product)
  const target = NAME_ALIASES[`${name}|${size}`] ?? name
  const byName = sameSize.filter(product => normalizeName(product.name) === target)
  const code = byName.length === 0 ? codeFor(order.product) : null
  const matches = code === null ? byName : sameSize.filter(product => product.code === code)
  return matches.length === 1 ? (matches[0] ?? null) : null
}

const cartonsFor = (cartons: DerivedCarton[], code: string, size: string): DerivedCarton[] => {
  const usable = cartons.filter(carton => carton.codes.includes(code))
  const exact = usable.filter(carton => normalizeSize(carton.size) === normalizeSize(size))
  return exact.length > 0 ? exact : usable.filter(carton => normalizeSize(carton.size) === packedSize(code, size))
}

export const deriveMaster = (sources: ActiveSources, producers: DeriveProducer[]): DerivedMaster => {
  const warnings = new Set<string>()
  const codesByName = codeIndex(sources.codes)
  const codeFor = (name: string): string | null => codesByName.get(normalizeName(name)) ?? null

  const cartons: DerivedCarton[] = sources.cartons.map(carton => {
    const codes: string[] = []
    for (const user of carton.users) {
      const code = codeFor(user)
      if (code === null) warnings.add(`${user} di 03B belum ada di daftar Kode Produk`)
      else if (!codes.includes(code)) codes.push(code)
    }
    return { ...carton, codes }
  })

  const products: DerivedProduct[] = sources.products.map(product => {
    const code = product.code ?? codeFor(product.name)
    if (code === null) {
      warnings.add(`${product.name} ${product.size}: kode produk belum ditemukan di daftar Kode Produk`)
      return { ...product, code, carton: null }
    }
    const matches = cartonsFor(cartons, code, product.size)
    if (matches.length > 1) warnings.add(`${code} ${product.size} cocok dengan dua baris 03B: ${matches.slice(0, 2).map(row => `${row.package} isi ${row.perBox} per ${row.box}`).join(' dan ')}.`)
    const match = matches.length === 1 ? matches[0] : undefined
    return { ...product, code, carton: match ? { package: match.package, perBox: match.perBox, box: match.box, weightGrams: match.weightGrams ?? null } : null }
  })

  const producerById = new Map(producers.map(producer => [producer.id, producer]))
  const boxMismatches: string[] = []
  const byEan = indexByEan(products)
  const indexes = new Map(producers.map(producer => [producer.id, { byEan, bySize: indexBySize(vendorProducts(products, producer.manufacturerNo)) }]))
  const otherVendors: ProductIndex = { byEan, bySize: indexBySize(vendorProducts(products, null)) }
  const orders: DerivedOrder[] = sources.orders.map(order => {
    const product = findProduct(order, indexes.get(order.producerId) ?? otherVendors, codeFor)
    const producer = producerById.get(order.producerId)
    const ownCarton = product ? logistoCarton(producer?.manufacturerNo ?? null, product) : null
    const carton = ownCarton ? { ...ownCarton, weightGrams: null } : product?.code ? product.carton : null
    const issues: string[] = []
    if (!product || product.code === null) issues.push('Produk belum cocok dengan master')
    else if (!carton) issues.push('Isi per kardus belum ada di 03B')
    if (!order.issued) issues.push('Tanggal terbit kosong')
    if (order.issued && order.deadline && order.deadline < order.issued) issues.push('Deadline lebih awal dari tanggal terbit')
    if (!/^PO\.?\s*(\d+)/i.test(order.number)) issues.push('Nomor PO tidak bisa dibaca')
    if (carton && Math.ceil(order.qty / carton.perBox) > 999) issues.push('Lebih dari 999 kardus')
    if (producer && !/^[A-Z]{4}$/.test(producer.code)) issues.push('Kode produsen harus 4 huruf')
    const standard = ownCarton ? 'standar Logisto' : '03B'
    if (carton && order.fileBox.perBox !== null && order.fileBox.perBox !== carton.perBox) boxMismatches.push(`${order.number}: Master PO menulis ${order.fileBox.perBox} per kardus, ${standard} ${carton.perBox}`)
    const [fileBox, cartonBox] = [boxNameIn(order.fileBox.box), boxNameOf(carton?.box ?? null)]
    if (fileBox && cartonBox && fileBox !== cartonBox) boxMismatches.push(`${order.number}: Master PO menulis kardus ${fileBox}, ${standard} kardus ${cartonBox}`)
    return { ...order, ean13: product?.ean13 ?? null, code: product?.code ?? null, perBox: carton?.perBox ?? null, box: carton?.box ?? null, cartonWeightGrams: carton?.weightGrams ?? null, issues }
  })

  return { products, cartons, orders, warnings: [...warnings], boxMismatches }
}
