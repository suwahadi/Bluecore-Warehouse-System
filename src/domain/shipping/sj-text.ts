export type RangeRef = { po: string; index: number; total: number }

export type SjDocument = {
  letters: number
  title: boolean
  numbers: string[]
  parties: boolean
  table: boolean
  poNumbers: string[]
  ranges: RangeRef[]
  loose: Array<{ list: string; total: number }>
  codes: string[]
}

export const SJ_TITLE = /S\s?U\s?R\s?A\s?T\s*J\s?A\s?L\s?A\s?N/i

const ARCHIVE_COPY = /Arsip\s*[-–—]?\s*Pengirim/i

const ORIGINAL_COPY = /Asli\s*[-–—]?\s*Penerima/i

const SJ_NUMBER = /SJ\/[A-Z]{4}\/\d{2}-\d{4}\/\d{3}/g

const PO_NUMBER = /\bPO\.?([0-9O]{0,5}[0-9][0-9O]{0,5})(?![A-Za-z])((?:\/[A-Z0-9][A-Z0-9-]*){0,3})/gi

const CARTON_RANGES = /\b(?:Kardus|Dus)\s*((?:\d{1,3}(?:-\d{1,3})?\s*,\s*)*\d{1,3}(?:-\d{1,3})?)\/(\d{1,3})/gi

const CARTON_CODE = /(?<![A-Za-z0-9])([A-Za-z]{4})[\s-]?(\d{2})[\s-]?(\d{4})[\s-]?(\d{3})(?:-([1-9]\d?))?(?![0-9])/g

const MAX_INDEX = 999

export const dropArchiveCopy = (text: string): string => {
  if (!ARCHIVE_COPY.test(text) || !ORIGINAL_COPY.test(text)) return text
  const kept = text.split('\f').filter(page => !ARCHIVE_COPY.test(page))
  return kept.length > 0 ? kept.join('\f') : text
}

const normalizeSjText = (text: string): string =>
  text
    .replace(/[   ]/g, ' ')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s*\/\s*/g, '/')
    .replace(/(\d)\s*-\s*(\d)/g, '$1-$2')
    .replace(/\bS\s*J\s*\//gi, 'SJ/')
    .replace(/\bP\s*[O0]\s*[O0]?\s*\.\s*/gi, 'PO.')

export const canonicalPo = (value: string): string =>
  value
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/^PO\.?/, 'PO.')

const poOf = (digits: string, rest: string): string => canonicalPo(`PO.${digits.replace(/O/gi, '0')}${rest}`)

const indexesOf = (list: string): number[] =>
  list.split(',').flatMap(part => {
    const [from = 0, to] = part.split('-').map(value => Number(value.trim()))
    if (to === undefined) return [from]
    return Array.from({ length: Math.max(0, Math.min(to, MAX_INDEX) - from + 1) }, (_, offset) => from + offset)
  })

type Located<T> = T & { at: number; end: number }

type RangeList = Located<{ list: string; total: number }>

const pairedPo = (pos: Array<Located<{ po: string }>>, ranges: RangeList[], range: RangeList, position: number): string | null => {
  const nextStart = ranges[position + 1]?.at ?? Number.POSITIVE_INFINITY
  const previousEnd = ranges[position - 1]?.end ?? Number.NEGATIVE_INFINITY
  const after = pos.find(po => po.at >= range.end && po.at < nextStart)
  if (after) return after.po
  return pos.findLast(po => po.end <= range.at && po.at >= previousEnd)?.po ?? null
}

export const readSjDocument = (raw: string): SjDocument => {
  const text = normalizeSjText(raw)
  const pos = [...text.matchAll(PO_NUMBER)].map(match => ({ po: poOf(match[1] ?? '', match[2] ?? ''), at: match.index, end: match.index + match[0].length }))
  const lists = [...text.matchAll(CARTON_RANGES)].map(match => ({ list: match[1] ?? '', total: Number(match[2]), at: match.index, end: match.index + match[0].length }))
  const paired = lists.map((range, position) => ({ ...range, po: pairedPo(pos, lists, range, position) }))
  const ranges = paired.flatMap(({ po, list, total }) => (po ? indexesOf(list).map(index => ({ po, index, total })) : []))
  return {
    letters: (text.match(/[A-Za-z]/g) ?? []).length,
    title: SJ_TITLE.test(text),
    numbers: [...new Set(text.toUpperCase().match(SJ_NUMBER) ?? [])],
    parties: /\bDARI\b/i.test(text) && /\bKEPADA\b/i.test(text),
    table: /Nama\s*Barang/i.test(text) && /Jumlah/i.test(text) && /Satuan/i.test(text) && (/Nomor\s*PO/i.test(text) || /Keterangan/i.test(text)),
    poNumbers: [...new Set(pos.map(po => po.po))],
    ranges,
    loose: paired.flatMap(({ po, list, total }) => (po ? [] : [{ list, total }])),
    codes: [...text.matchAll(CARTON_CODE)].map(([, code = '', ...parts]) => [code.toUpperCase(), ...parts].filter(Boolean).join('-')),
  }
}
