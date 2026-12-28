import { eq, like, or, sql, type SQL } from 'drizzle-orm'
import { dashedCartonCode } from '@/domain/packing/scan'
import { cartonBarcodeKey } from '@/domain/po/barcode'
import { escapeLike } from '../db/like'
import { cartons, productionJobs } from '../db/schema'

const snapshotText = (field: 'product' | 'variant' | 'ean13'): SQL => sql`lower(json_unquote(json_extract(${productionJobs.snapshot}, ${`$.${field}`})))`

export const productEan = (cari: string | undefined): SQL | undefined => {
  const text = cari?.trim() ?? ''
  return /^\d{13}$/.test(text) ? eq(snapshotText('ean13'), text) : undefined
}

export const cartonSearch = (cari: string | undefined): SQL | undefined => {
  const text = cari?.trim()
  if (!text) return undefined
  const barcode = cartonBarcodeKey(text)
  if (barcode) return eq(cartons.barcode, barcode)
  const pattern = `%${escapeLike((dashedCartonCode(text) ?? text).toLowerCase())}%`
  return or(like(productionJobs.number, pattern), like(cartons.code, pattern), like(snapshotText('product'), pattern), like(snapshotText('variant'), pattern))
}
