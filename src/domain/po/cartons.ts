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

export const cartonCode = (producerCode: string, issued: string, number: string, index: number): string => {
  const serial = serialOf(number)
  if (!/^\d{4}-/.test(issued) || serial === null || serial < 1 || serial > 9999 || index < 1 || index > 999) throw new Error('Kode kardus belum bisa dibuat. Periksa nomor PO dan tanggal terbit.')
  return `${producerCode}-${issued.slice(2, 4)}-${String(serial).padStart(4, '0')}-${String(index).padStart(3, '0')}`
}

type CartonCodeOrder = { producerId: string; number: string; issued: string }

export const cartonCodeKey = (order: CartonCodeOrder): string | null => {
  const serial = serialOf(order.number)
  return serial === null || !/^\d{4}-/.test(order.issued) ? null : `${order.producerId}:${order.issued.slice(2, 4)}:${serial}`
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
