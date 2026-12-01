import { ean13From } from '@/domain/sources/cells'

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const R = L.map(pattern => [...pattern].map(bit => (bit === '1' ? '0' : '1')).join(''))
const G = R.map(pattern => [...pattern].reverse().join(''))
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

export const ean13Bars = (value: string): string | null => {
  if (!/^\d{13}$/.test(value) || ean13From(value) !== value) return null
  const digits = [...value].map(Number)
  const parity = PARITY[digits[0] ?? 0] ?? 'LLLLLL'
  const left = digits
    .slice(1, 7)
    .map((digit, index) => (parity[index] === 'L' ? L : G)[digit])
    .join('')
  const right = digits
    .slice(7)
    .map(digit => R[digit])
    .join('')
  return `101${left}01010${right}101`
}

const CODE128 = '11011001100 11001101100 11001100110 10010011000 10010001100 10001001100 10011001000 10011000100 10001100100 11001001000 11001000100 11000100100 10110011100 10011011100 10011001110 10111001100 10011101100 10011100110 11001110010 11001011100 11001001110 11011100100 11001110100 11101101110 11101001100 11100101100 11100100110 11101100100 11100110100 11100110010 11011011000 11011000110 11000110110 10100011000 10001011000 10001000110 10110001000 10001101000 10001100010 11010001000 11000101000 11000100010 10110111000 10110001110 10001101110 10111011000 10111000110 10001110110 11101110110 11010001110 11000101110 11011101000 11011100010 11011101110 11101011000 11101000110 11100010110 11101101000 11101100010 11100011010 11101111010 11001000010 11110001010 10100110000 10100001100 10010110000 10010000110 10000101100 10000100110 10110010000 10110000100 10011010000 10011000010 10000110100 10000110010 11000010010 11001010000 11110111010 11000010100 10001111010 10100111100 10010111100 10010011110 10111100100 10011110100 10011110010 11110100100 11110010100 11110010010 11011011110 11011110110 11110110110 10101111000 10100011110 10001011110 10111101000 10111100010 11110101000 11110100010 10111011110 10111101110 11101011110 11110101110 11010000100 11010010000 11010011100 1100011101011'.split(' ')
const START_B = 104
const START_C = 105
const CODE_C = 99
const STOP = 106

const withChecksum = (start: number, values: number[]): number[] => [start, ...values, values.reduce((sum, value, position) => sum + value * (position + 1), start) % 103]

const code128Pattern = (values: number[]): string => [...values, STOP].map(value => CODE128[value] ?? '').join('')

export const poBarcodeText = (number: string): string => number.toUpperCase().replace(/[^A-Z0-9]/g, '')

export const code128Values = (text: string): number[] | null => {
  const match = /^([\x20-\x7e]*?\D)(\d+)$/.exec(text)
  if (!match || text.length > 32) return null
  const odd = (match[2] ?? '').length % 2
  const prefix = (match[1] ?? '') + (match[2] ?? '').slice(0, odd)
  const digits = (match[2] ?? '').slice(odd)
  const pairs = digits ? [CODE_C, ...(digits.match(/../g) ?? []).map(Number)] : []
  return withChecksum(START_B, [...Array.from(prefix, char => char.charCodeAt(0) - 32), ...pairs])
}

export const code128Bars = (text: string): string | null => {
  const values = code128Values(text)
  return values ? code128Pattern(values) : null
}

export const code128DigitBars = (digits: string): string | null => {
  if (!/^(\d\d){1,16}$/.test(digits)) return null
  return code128Pattern(withChecksum(START_C, (digits.match(/../g) ?? []).map(Number)))
}

const CARTON_MULTIPLIER = 38742048903n
const CARTON_OFFSET = 27182818284n
const CARTON_INVERSE = 6368224567n
const CARTON_MODULUS = 100000000000n
const CARTON_CODE_PROBLEM = 'Kode kardus belum bisa dibuat. Periksa produsen, nomor PO, tanggal terbit, dan BN.'

const mod10CheckDigit = (body: string): string => {
  const sum = [...body].reverse().reduce((total, digit, position) => total + Number(digit) * (position % 2 === 0 ? 3 : 1), 0)
  return String((10 - (sum % 10)) % 10)
}

const producerPrefix = (manufacturerNo: number): number | null => {
  if (!Number.isInteger(manufacturerNo) || manufacturerNo < 1) return null
  const prefix = manufacturerNo < 10 ? 10 + manufacturerNo : 11 + manufacturerNo
  return prefix <= 99 ? prefix : null
}

const inRange = (value: number, min: number, max: number): boolean => Number.isInteger(value) && value >= min && value <= max

export const cartonBarcode14 = (input: { manufacturerNo: number; serial: number; issuedYear: string; batch: number; index: number }): string => {
  const prefix = producerPrefix(input.manufacturerNo)
  const year = /^\d{2}(\d{2})/.exec(input.issuedYear)?.[1]
  if (prefix === null || !year || !inRange(input.serial, 1, 9999) || !inRange(input.batch, 1, 99) || !inRange(input.index, 1, 999)) throw new Error(CARTON_CODE_PROBLEM)
  const plain = BigInt(`${year}${String(input.serial).padStart(4, '0')}${String(input.batch).padStart(2, '0')}${String(input.index).padStart(3, '0')}`)
  const body = `${prefix}${((plain * CARTON_MULTIPLIER + CARTON_OFFSET) % CARTON_MODULUS).toString().padStart(11, '0')}`
  return `${body}${mod10CheckDigit(body)}`
}

export const parseCartonBarcode14 = (code: string): { pp: number; yy: string; serial: number; batch: number; index: number } | null => {
  if (!/^\d{14}$/.test(code) || code.startsWith('20') || mod10CheckDigit(code.slice(0, 13)) !== code[13]) return null
  const scrambled = BigInt(code.slice(2, 13))
  const plain = (((((scrambled - CARTON_OFFSET) % CARTON_MODULUS) + CARTON_MODULUS) % CARTON_MODULUS) * CARTON_INVERSE) % CARTON_MODULUS
  const text = plain.toString().padStart(11, '0')
  return { pp: Number(code.slice(0, 2)), yy: text.slice(0, 2), serial: Number(text.slice(2, 6)), batch: Number(text.slice(6, 8)), index: Number(text.slice(8, 11)) }
}

export const spacedCartonBarcode = (code: string): string => `${code.slice(0, 2)} ${code.slice(2, 6)} ${code.slice(6, 10)} ${code.slice(10)}`

export const withoutAimPrefix = (text: string): string => text.trim().replace(/^\][CE][0-4]/i, '').trim()

export const cartonBarcodeKey = (text: string): string | null => {
  const digits = withoutAimPrefix(text).replace(/\s+/g, '')
  return /^\d{14}$/.test(digits) ? digits : null
}
