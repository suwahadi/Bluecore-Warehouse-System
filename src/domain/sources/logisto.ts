import type { CartonBox } from './boxes'
import { normalizeSize } from './cells'
import { packedSize } from './karton'

type CodedProduct = { code: string | null; size: string }

export type VendorCarton = { package: string; size: string; perBox: number; box: CartonBox; layout: string; codes: readonly string[] }

export const LOGISTO_MANUFACTURER_NO = 8

const LOGISTO_EAN_PREFIX = '8998'

const ESSEN = ['EEMC', 'EEMA', 'EETB', 'EEPC', 'EESC', 'EEIC', 'EEBL', 'EELV', 'EEADB', 'EEATCP', 'EEDMH'] as const

const ESSEN_TETES = [...ESSEN, 'EEJM', 'EEJA', 'EEKC', 'EEIS', 'SSS', 'SSKC', 'SSJA'] as const

export const LOGISTO_CARTONS: readonly VendorCarton[] = [
  { package: 'Botol Fliptop', size: '25 ml', perBox: 117, box: 'Kardus Logisto', layout: '9 baris × 13 botol, 1 tingkat', codes: ['FB', 'GM', 'AQS', ...ESSEN] },
  { package: 'Botol Tetes', size: '15 ml', perBox: 135, box: 'Kardus Logisto', layout: '10 baris zigzag (14 dan 13), 1 tingkat', codes: [...ESSEN_TETES, 'SSB', 'SSM'] },
  { package: 'Botol Tetes', size: '30 ml', perBox: 70, box: 'Kardus Logisto', layout: '7 baris × 10 botol, 1 tingkat', codes: ESSEN_TETES },
]

const isLogistoEan = (ean13: string): boolean => ean13.startsWith(LOGISTO_EAN_PREFIX)

export const makerNoOf = (ean13: string): number | null => (isLogistoEan(ean13) ? LOGISTO_MANUFACTURER_NO : null)

export const logistoCarton = (manufacturerNo: number | null, { code, size }: CodedProduct): VendorCarton | null => {
  if (manufacturerNo !== LOGISTO_MANUFACTURER_NO || code === null) return null
  return LOGISTO_CARTONS.find(carton => carton.codes.includes(code) && normalizeSize(carton.size) === packedSize(code, size)) ?? null
}

const sameProductKey = ({ code, size }: CodedProduct): string => `${code ?? ''} ${normalizeSize(size)}`

export const vendorProducts = <T extends CodedProduct & { ean13: string }>(products: readonly T[], manufacturerNo: number | null): T[] => {
  if (manufacturerNo !== LOGISTO_MANUFACTURER_NO) return products.filter(product => !isLogistoEan(product.ean13))
  const own = new Set(products.filter(product => isLogistoEan(product.ean13)).map(sameProductKey))
  return products.filter(product => isLogistoEan(product.ean13) || !own.has(sameProductKey(product)))
}
