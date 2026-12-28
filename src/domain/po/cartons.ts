import { labelYearOf } from './number'

export const serialOf = (number: string): number | null => {
  const match = number.match(/^PO\.?\s*(\d+)/i)
  return match ? Number(match[1]) : null
}

export const cartonTotals = (qty: number, perBox: number): { full: number; rest: number; total: number } => {
  const full = Math.floor(qty / perBox)
  const rest = qty % perBox
  return { full, rest, total: full + (rest > 0 ? 1 : 0) }
}

export const pcsInCarton = (qty: number, perBox: number, index: number): number => (index < cartonTotals(qty, perBox).total ? perBox : qty - perBox * (index - 1))

export const cartonCode = (producerCode: string, year: number | null, number: string, index: number, suffix = 1): string => {
  const serial = serialOf(number)
  if (year === null || serial === null || serial < 1 || serial > 9999 || index < 1 || index > 999) throw new Error('Kode kardus belum bisa dibuat. Periksa nomor PO dan tanggal terbit.')
  const code = `${producerCode}-${String(year).slice(-2)}-${String(serial).padStart(4, '0')}-${String(index).padStart(3, '0')}`
  return suffix > 1 ? `${code}-${suffix}` : code
}

type CartonCodeOrder = { producerId: string; number: string; issued: string }

export const cartonCodeKey = (order: CartonCodeOrder): string | null => {
  const serial = serialOf(order.number)
  const year = labelYearOf(order.number, order.issued)
  return serial === null || year === null ? null : `${order.producerId}:${year}:${serial}`
}

export const cartonCodeClash = (a: string, b: string): string => `Nomor ${a} dan ${b} menghasilkan kode kardus yang sama`

export const cartonCodeClashes = (orders: CartonCodeOrder[]): string[] => {
  const first = new Map<string, string>()
  const clashes: string[] = []
  for (const order of orders) {
    const key = cartonCodeKey(order)
    if (key === null) continue
    const earlier = first.get(key)
    if (earlier === undefined) first.set(key, order.number)
    else clashes.push(cartonCodeClash(earlier, order.number))
  }
  return clashes
}
