export type Lot = { id: string; producedOn: string; seq: number; bn: string; ed: string; from: number; to: number; by: string; at: string }

export type LotInput = { producedOn: string; seq: number; from: number }

export type PeerLot = { ean13: string; code: string; producedOn: string; seq: number }

const pad = (value: number): string => String(value).padStart(2, '0')

export const isCalendarDate =(date: string): boolean => {
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return false
  const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return parsed.toISOString().slice(0, 10) === date
}

export const batchNumber = (code: string, manufacturerNo: number, producedOn: string, seq: number): string =>
  `${code}/${manufacturerNo}/${producedOn.slice(2, 4)}${producedOn.slice(5, 7)}${producedOn.slice(8, 10)}-${pad(seq)}`

export const expiryDate = (producedOn: string): string => {
  const year = Number(producedOn.slice(0, 4)) + 2
  const month = Number(producedOn.slice(5, 7))
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return `${year}-${pad(month)}-${pad(Math.min(Number(producedOn.slice(8, 10)), lastDay))}`
}

export const shortDate = (date: string): string => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(2, 4)}`

export const suggestSeq = (earlier: LotInput[], producedOn: string, peers: PeerLot[], product: { ean13: string; code: string }): number => {
  const sameDay = peers.filter(peer => peer.producedOn === producedOn && peer.code === product.code)
  const sameEan = sameDay.filter(peer => peer.ean13 === product.ean13).map(peer => peer.seq)
  const base = sameEan.length > 0 ? Math.max(...sameEan) : Math.max(0, ...sameDay.map(peer => peer.seq)) + 1
  return Math.min(99, base + earlier.filter(lot => lot.producedOn === producedOn).length)
}

type LotRules = { total: number; today: string; code: string | null; manufacturerNo: number | null; printed: ReadonlyMap<number, string> }

export const validateLots = (input: LotInput[], rules: LotRules): { lots: Omit<Lot, 'by' | 'at'>[] } | { problem: string } => {
  if (input.length === 0) return { problem: 'Isi minimal satu tanggal produksi.' }
  if (input.length > 1) return { problem: 'Satu PO satu BN. Isi satu tanggal produksi untuk semua kardus.' }
  for (const [index, lot] of input.entries()) {
    const start = index === 0 ? 1 : (input[index - 1]?.from ?? 0) + 1
    if (!Number.isInteger(lot.from) || (index === 0 ? lot.from !== 1 : lot.from < start) || lot.from > rules.total)
      return { problem: `Kardus batch ${index + 1} harus mulai dari ${start} dan tidak lebih dari ${rules.total}.` }
  }
  if (input.some(lot => !isCalendarDate(lot.producedOn))) return { problem: 'Isi tanggal produksi.' }
  if (rules.manufacturerNo === null) return { problem: 'Kode manufacturer produsen belum ada.' }
  const manufacturerNo = rules.manufacturerNo
  if (!rules.code || !/^[A-Z]{2,6}$/.test(rules.code) || input.some(lot => !Number.isInteger(lot.seq) || lot.seq < 1 || lot.seq > 99))
    return { problem: 'Kode batch tidak sah. Periksa kode produk, manufacturer, tanggal, dan urutan 01–99.' }
  const code = rules.code
  const expired = input.find(lot => expiryDate(lot.producedOn) <= rules.today)
  if (expired) return { problem: `Tanggal produksi ${expired.producedOn} sudah lewat masa kedaluwarsa.` }
  const lots = input.map((lot, index) => ({
    id: `B${index + 1}`,
    producedOn: lot.producedOn,
    seq: lot.seq,
    bn: batchNumber(code, manufacturerNo, lot.producedOn, lot.seq),
    ed: expiryDate(lot.producedOn),
    from: lot.from,
    to: (input[index + 1]?.from ?? rules.total + 1) - 1,
  }))
  for (const [carton, bn] of rules.printed) {
    const lot = lots.find(item => carton >= item.from && carton <= item.to)
    if (lot?.bn !== bn) return { problem: `Label kardus ${carton} sudah dicetak dengan BN ${bn}. Batch-nya tidak bisa diubah.` }
  }
  return { lots }
}

export const preparationMessage = (problems: string[]): string => `${problems.map(problem => problem.replace(/\.$/, '')).join('. ')}. Label belum bisa dicetak.`
