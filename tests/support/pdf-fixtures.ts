import { deflateSync } from 'node:zlib'

export type PdfPart = { id: number; dict: string; stream?: Uint8Array; length?: string }

const latin1 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'latin1'))

export const flate = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(deflateSync(Buffer.from(text, 'latin1')))

export const buildPdf = (parts: readonly PdfPart[], trailer = '/Root 1 0 R'): Uint8Array<ArrayBuffer> => {
  const chunks: Uint8Array[] = [latin1('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')]
  for (const part of parts) {
    if (!part.stream) {
      chunks.push(latin1(`${part.id} 0 obj\n${part.dict}\nendobj\n`))
      continue
    }
    const dict = part.dict.replace(/>>\s*$/, `/Length ${part.length ?? part.stream.byteLength} >>`)
    chunks.push(latin1(`${part.id} 0 obj\n${dict}\nstream\n`), part.stream, latin1('\nendstream\nendobj\n'))
  }
  chunks.push(latin1(`trailer\n<< ${trailer} >>\n%%EOF\n`))
  return Uint8Array.from(Buffer.concat(chunks))
}

export const glyphCodes = (text: string): Map<string, number> => new Map([...new Set(text)].map((char, at) => [char, at + 3]))

const hex4 = (value: number): string => value.toString(16).toUpperCase().padStart(4, '0')

export const toUnicode = (codes: Map<string, number>): string => {
  const entries = [...codes].map(([char, code]) => `<${hex4(code)}> <${hex4(char.charCodeAt(0))}>`)
  return `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /Uji def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${entries.length} beginbfchar ${entries.join(' ')} endbfchar endcmap end end`
}

export const chromeRun = (font: string, size: number, x: number, y: number, text: string, codes: Map<string, number>): string =>
  `BT\n/${font} ${size} Tf\n1 0 0 -1 ${x} ${y} Tm\n${[...text].map((char, at) => `${at > 0 ? `${(size * 0.55).toFixed(4)} 0 Td ` : ''}<${hex4(codes.get(char) ?? 0)}> Tj`).join('\n')}\nET\n`

export const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46])
