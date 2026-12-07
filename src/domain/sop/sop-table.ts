import { normalizeName, normalizeSize } from '@/domain/sources/cells'
import type { CartonBox } from '@/domain/sources/karton'

export type SopCartonRow = { package: string; size: string; box: CartonBox; perBox: number; layout: string; layer: string; partition: string }

type SopTableRow = { name: string; package: string; size: string; box: CartonBox; perBox: number }

export const SOP_CARTON_TABLE: readonly SopTableRow[] = [
  { name: 'Agro 100 mL', package: 'Botol Agro', size: '100 ml', box: 'Kardus XL', perBox: 90 },
  { name: 'Agro 250 mL', package: 'Botol Agro', size: '250 ml', box: 'Kardus L', perBox: 24 },
  { name: 'Agro 500 mL', package: 'Botol Agro', size: '500 ml', box: 'Kardus L', perBox: 15 },
  { name: 'Agro 1 L', package: 'Botol Agro', size: '1000 ml', box: 'Kardus XL', perBox: 15 },
  { name: 'Fliptop 30 mL', package: 'Botol Fliptop', size: '25 ml', box: 'Kardus L', perBox: 270 },
  { name: 'Fliptop 100 mL', package: 'Botol Fliptop', size: '100 ml', box: 'Kardus XL', perBox: 168 },
  { name: 'Fliptop 250 mL', package: 'Botol Fliptop', size: '250 ml', box: 'Kardus L', perBox: 28 },
  { name: 'Botol tetes 15 mL', package: 'Botol Tetes', size: '15 ml', box: 'Kardus L', perBox: 270 },
  { name: 'Botol tetes 30 mL', package: 'Botol Tetes', size: '30 ml', box: 'Kardus L', perBox: 154 },
  { name: 'Bio Balance (box)', package: 'Bag/Sachet Aluvo', size: '10g × 10pcs (1 pak)', box: 'Kardus XL', perBox: 30 },
  { name: 'Pelet 55 g', package: 'Botol Zam Zam', size: '55 gr', box: 'Kardus XL', perBox: 132 },
]

const packSize = (size: string): boolean => /×|pak/i.test(size)

export const sopTableDiffers = (row: { package: string; size: string; perBox: number; box: string }): string => {
  const match = SOP_CARTON_TABLE.find(
    item => normalizeName(item.package) === normalizeName(row.package) && packSize(item.size) === packSize(row.size) && normalizeSize(item.size) === normalizeSize(row.size),
  )
  return !match || (match.perBox === row.perBox && match.box === row.box) ? '' : `SOP: ${match.perBox} per ${match.box}`
}
