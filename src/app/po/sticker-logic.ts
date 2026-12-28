import { formatKg, labelWeightOf } from '@/domain/packing/weight'
import { code128Values, poBarcodeText } from '@/domain/po/barcode'
import { shortDate } from '@/domain/po/lots'
import { boxNameOf, type BoxName } from '@/domain/sources/boxes'
import type { PoDetail } from '@/server/services/po-service'
import type { StickerData } from '@/server/services/production-service'

export type StickerKind = 'FULFILLMENT' | 'PRODUKSI'

export const stickerPages = (stickers: StickerData[]): Array<{ kind: StickerKind; sticker: StickerData }> =>
  stickers.flatMap(sticker => [
    { kind: 'FULFILLMENT' as const, sticker },
    { kind: 'PRODUKSI' as const, sticker },
  ])

export const barcodePath = (bits: string): string => {
  let path = ''
  for (let start = 0; start < bits.length; ) {
    if (bits[start] !== '1') {
      start++
      continue
    }
    let end = start
    while (bits[end] === '1') end++
    path += `M${start} 0h${end - start}v100h-${end - start}z`
    start = end
  }
  return path
}

const BOX_DIMENSIONS: Record<BoxName, [length: string, width: string, height: string]> = { L: ['36', '21,5', '20'], XL: ['46', '26', '28'], Logisto: ['31,5', '22', '9'] }

export const boxDimensionText = (box: BoxName | null): string | null => {
  if (!box) return null
  const [length, width, height] = BOX_DIMENSIONS[box]
  return `${box} = Panjang ${length} cm x Lebar ${width} cm x Tinggi ${height} cm`
}

export const weightCell = (weightGrams: number | null): { className: string; text: string } =>
  weightGrams === null ? { className: 'ol-r ol-h5 ol-v ol-weight is-manual', text: 'kg' } : { className: 'ol-r ol-h5 ol-v ol-weight has-kg', text: formatKg(weightGrams) }

export const stickerBarcodes = (sticker: StickerData, kind: StickerKind): { po: string | null; product: string | null; carton: string | null } => {
  const po = poBarcodeText(sticker.number)
  return { po: code128Values(po) ? po : null, product: kind === 'FULFILLMENT' && sticker.ean13 ? sticker.ean13 : null, carton: kind === 'PRODUKSI' ? sticker.barcode : null }
}

export const previewSticker = (detail: PoDetail, index: number): StickerData | null => {
  const job = detail.job
  const carton = job?.cartons.find(row => row.index === index)
  const lot = job?.lots.find(item => index >= item.from && index <= item.to)
  if (!job || !carton || !lot) return null
  return {
    index,
    total: detail.cartons.total,
    code: carton.code ?? '',
    number: detail.number,
    product: detail.product,
    variant: detail.variant,
    qty: carton.qty,
    box: boxNameOf(detail.box),
    ean13: detail.ean13 ?? '',
    bn: lot.bn,
    ed: shortDate(lot.ed),
    producerLabel: detail.sticker.producerLabel,
    barcode: carton.barcode,
    weightGrams: labelWeightOf(carton.qty, detail.perBox, detail.cartonWeightGrams),
  }
}
