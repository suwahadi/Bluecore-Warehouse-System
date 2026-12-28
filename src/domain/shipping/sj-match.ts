import { WITHDRAWN_DETAIL, type ShipmentDetail, type ShipmentRow } from './shipment'
import { canonicalPo, type SjDocument } from './sj-text'

export const SJ_BLURRY = 'Foto kurang jelas atau tulisan tidak terbaca. Foto ulang dengan cahaya cukup, atau upload PDF digital.'

const UNKNOWN_DETAIL = 'Tidak ada di surat jalan ini atau milik produsen lain'

const LOOSE_DETAIL = 'Nomor PO di baris ini tidak terbaca'

const UNREAD_ROW = { id: null, label: 'Kolom Kardus', code: '', status: 'tak_terbaca', detail: 'Foto ulang lebih jelas, atau pakai Cari nomor surat jalan.' } as const

const PRODUCER_CODE = /^[A-Z]{4}$/

const MIN_OCR_LETTERS = 25

export type SjCheck = { label: string; ok: boolean }

export type SjRowStatus = 'cocok' | 'ditarik' | 'luar' | 'ganda' | 'tak_terbaca'

export type SjRow = { id: string | null; label: string; code: string; status: SjRowStatus; detail: string }

export type SjPoResult = { number: string; product: string; rows: SjRow[]; missing: string[] }

export type SjMatch = { pos: SjPoResult[]; unknown: Array<{ label: string; detail: string }>; matched: string[]; missing: number; fromList: boolean; allWithdrawn: boolean; problems: string[]; ok: boolean }

export type SjTarget = { number: string; row: ShipmentRow | null; problem: string | null }

type DetailPo = ShipmentDetail['pos'][number]

export const resolveSjNumber = (numbers: readonly string[], rows: readonly ShipmentRow[], ownCode: string): SjTarget => {
  if (numbers.length === 0) return { number: '', row: null, problem: null }
  const listed = rows.filter(row => numbers.includes(row.number))
  const ready = listed.filter(row => row.status === 'siap_jalan')
  const known = listed.length > 1 && ready.length === 1 ? ready : listed
  if (known.length > 1) return { number: known[0]?.number ?? '', row: null, problem: `Ada lebih dari satu surat jalan di file: ${known.map(row => row.number).join(', ')}. Upload satu surat jalan saja.` }
  const [row] = known
  if (row) {
    if (row.status === 'batal') return { number: row.number, row, problem: 'Surat jalan ini sudah dibatalkan. Gunakan nomor baru.' }
    if (row.status === 'terkirim') return { number: row.number, row, problem: `Surat jalan ${row.number} sudah divalidasi (Terkirim).` }
    return { number: row.number, row, problem: null }
  }
  const number = numbers[0] ?? ''
  if (number.split('/')[1] !== ownCode) return { number, row: null, problem: `Surat jalan ${number} milik produsen lain.` }
  return { number, row: null, problem: `Surat jalan ${number} tidak ditemukan di daftar Siap jalan. Cetak surat jalan dari panel Cetak surat jalan dulu.` }
}

export const matchPo = (value: string, pos: readonly DetailPo[]): DetailPo | null => {
  const wanted = canonicalPo(value)
  const exact = pos.find(po => canonicalPo(po.number) === wanted)
  if (exact) return exact
  const [serial, written] = wanted.split('/')
  const code = written && PRODUCER_CODE.test(written) ? written : undefined
  const near = pos.filter(po => {
    const [poSerial, poCode] = canonicalPo(po.number).split('/')
    return poSerial === serial && (code === undefined || code === poCode)
  })
  return near.length === 1 ? (near[0] ?? null) : null
}

const foreignCode = (po: string, ownCode: string): boolean => {
  const code = canonicalPo(po).split('/')[1] ?? ''
  return PRODUCER_CODE.test(code) && code !== ownCode
}

export const judgeSjDocument = (doc: SjDocument, context: { ocr: boolean; ownCode: string; problem: string | null; detail: ShipmentDetail | null }): { checks: SjCheck[]; problems: string[] } => {
  if (context.ocr && doc.letters < MIN_OCR_LETTERS) return { checks: [], problems: [SJ_BLURRY] }
  const { detail } = context
  const known = detail ? doc.poNumbers.filter(po => matchPo(po, detail.pos)) : []
  const poProblems = detail
    ? doc.poNumbers.filter(po => !matchPo(po, detail.pos)).map(po => (foreignCode(po, context.ownCode) ? `PO ${po} milik produsen lain.` : `PO ${po} tidak ada di surat jalan ${detail.number}.`))
    : []
  const checks = [
    { label: 'Judul SURAT JALAN', ok: doc.title },
    { label: 'Nomor surat jalan (SJ/KODE/MM-YYYY/NNN)', ok: doc.numbers.length > 0 },
    { label: 'Kotak DARI dan KEPADA', ok: doc.parties },
    { label: 'Tabel barang (Nama Barang, Jumlah, Satuan, Nomor PO)', ok: doc.table },
    { label: 'Nomor PO yang dikenal', ok: known.length > 0 },
  ]
  if (!doc.title) return { checks, problems: ['Bukan surat jalan: judul SURAT JALAN tidak ditemukan.', ...poProblems, ...(context.ocr ? [SJ_BLURRY] : [])] }
  const problems = [
    ...(doc.numbers.length === 0 ? ['Nomor surat jalan tidak terbaca.'] : []),
    ...(context.problem ? [context.problem] : []),
    ...poProblems,
    ...(doc.parties ? [] : ['Kotak DARI/KEPADA tidak ditemukan.']),
    ...(doc.table ? [] : ['Tabel barang (No / Nama Barang / Jumlah / Satuan / Kardus / Nomor PO) tidak ditemukan.']),
    ...(doc.poNumbers.length === 0 ? ['Nomor PO tidak terbaca.'] : []),
  ]
  return { checks, problems: context.ocr && problems.length > 0 ? [...problems, SJ_BLURRY] : problems }
}

const countOf = (keys: readonly string[]): Map<string, number> => keys.reduce((counts, key) => counts.set(key, (counts.get(key) ?? 0) + 1), new Map<string, number>())

const keyOf = (po: DetailPo, index: number): string => `${po.number}#${index}`

const openCartons = (po: DetailPo) => po.cartons.filter(carton => carton.state === 'dicetak')

const build = (detail: ShipmentDetail, counts: Map<string, number>, unknown: SjMatch['unknown'], fromList: boolean, written: (po: DetailPo) => boolean): SjMatch => {
  const pos = detail.pos.flatMap(po => {
    const rows = Array.from({ length: po.total }, (_, offset) => offset + 1).flatMap((index): SjRow[] => {
      const count = counts.get(keyOf(po, index)) ?? 0
      if (count === 0) return []
      const carton = po.cartons.find(item => item.index === index)
      const base = { id: carton?.id ?? null, label: `Kardus ${index}/${po.total}`, code: carton?.code ?? '' }
      if (count > 1) return [{ ...base, status: 'ganda', detail: `Tertulis ${count} kali di dokumen` }]
      if (carton?.state === 'dicetak') return [{ ...base, status: 'cocok', detail: `${carton.pcs} pcs` }]
      if (carton?.state === 'ditarik') return [{ ...base, status: 'ditarik', detail: WITHDRAWN_DETAIL }]
      return [{ ...base, status: 'luar', detail: `Kardus ini tidak tercetak di ${detail.number}` }]
    })
    if (rows.length === 0 && !fromList && written(po) && openCartons(po).length > 0) return [{ number: po.number, product: `${po.product} ${po.variant}`, rows: [UNREAD_ROW], missing: [] }]
    const missing = openCartons(po)
      .filter(carton => !counts.has(keyOf(po, carton.index)))
      .sort((a, b) => a.index - b.index)
      .map(carton => `Kardus ${carton.index}/${po.total}`)
    return rows.length > 0 || missing.length > 0 ? [{ number: po.number, product: `${po.product} ${po.variant}`, rows, missing }] : []
  })
  const rows = pos.flatMap(po => po.rows)
  const matched = rows.flatMap(item => (item.status === 'cocok' && item.id ? [item.id] : []))
  const listed = detail.pos.flatMap(po => po.cartons)
  const problems = detail.pos.filter(po => !written(po) && pos.some(result => result.number === po.number && result.rows.some(item => item.status === 'cocok'))).map(po => `PO ${po.number} tidak tertulis di surat jalan ini.`)
  return {
    pos,
    unknown,
    matched,
    missing: pos.reduce((total, po) => total + po.missing.length, 0),
    fromList,
    allWithdrawn: listed.some(carton => carton.state === 'ditarik') && !listed.some(carton => carton.state === 'dicetak'),
    problems,
    ok: matched.length > 0 && unknown.length === 0 && rows.every(item => item.status === 'cocok' || item.status === 'ditarik') && problems.length === 0,
  }
}

const listedKeys = (detail: ShipmentDetail): Map<string, number> =>
  new Map(detail.pos.flatMap(po => po.cartons.filter(carton => carton.state === 'dicetak' || carton.state === 'ditarik').map(carton => [keyOf(po, carton.index), 1] as const)))

export const listMatch = (detail: ShipmentDetail): SjMatch => build(detail, listedKeys(detail), [], true, () => true)

export const matchSjCartons = (detail: ShipmentDetail, doc: SjDocument): SjMatch => {
  const unknown: SjMatch['unknown'] = doc.loose.map(range => ({ label: `Kardus ${range.list}/${range.total}`, detail: LOOSE_DETAIL }))
  const rangeKeys = doc.ranges.flatMap(range => {
    const po = matchPo(range.po, detail.pos)
    if (!po) return []
    if (range.total !== po.total || range.index < 1 || range.index > po.total) {
      unknown.push({ label: `${po.number} · Kardus ${range.index}/${range.total}`, detail: UNKNOWN_DETAIL })
      return []
    }
    return [keyOf(po, range.index)]
  })
  const codeKeys = doc.codes.flatMap(code => {
    const po = detail.pos.find(item => item.cartons.some(carton => carton.code === code))
    const carton = po?.cartons.find(item => item.code === code)
    if (!po || !carton) {
      unknown.push({ label: code, detail: UNKNOWN_DETAIL })
      return []
    }
    return [keyOf(po, carton.index)]
  })
  const byRange = countOf(rangeKeys)
  const byCode = countOf(codeKeys)
  const counts = new Map([...new Set([...byRange.keys(), ...byCode.keys()])].map(key => [key, Math.max(byRange.get(key) ?? 0, byCode.get(key) ?? 0)]))
  const fromList = counts.size === 0 && unknown.length === 0
  const written = (po: DetailPo) => doc.poNumbers.some(value => matchPo(value, [po]) !== null)
  return build(detail, fromList ? listedKeys(detail) : counts, unknown, fromList, written)
}
