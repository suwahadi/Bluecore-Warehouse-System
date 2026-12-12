import { readFileSync } from 'node:fs'
import { trueTypeGlyphs, type TrueTypeGlyph } from '@/app/pengiriman/glyph-shapes'
import { buildPdf, flate, type PdfPart } from './pdf-fixtures'

const fontFile = (name: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../../node_modules/pdfjs-dist/standard_fonts/${name}`, import.meta.url)))

export const liberationFonts = (): Uint8Array[] => [fontFile('LiberationSans-Regular.ttf'), fontFile('LiberationSans-Bold.ttf')]

export type DrawnCell = { text: string; at: number }

export type DrawnRun = { x: number; y: number; size: number; bold?: boolean; cells: DrawnCell[]; split?: number }

type PlacedGlyph = { key: string; at: number; cellEnd: boolean }

const SPACE_ADVANCE = 0.278

const glyphSet = (bytes: Uint8Array): Map<string, TrueTypeGlyph> => new Map(trueTypeGlyphs(bytes).map(glyph => [glyph.char, glyph]))

const lookalike = (glyph: TrueTypeGlyph): string =>
  glyph.outline
    .map(contour => contour.map((point, index) => `${(point.x * 0.97 + 0.006).toFixed(4)} ${(point.y * 0.99).toFixed(4)} ${index === 0 ? 'm' : 'l'}`).join('\n'))
    .join('\nh\n')

const octal = (code: number): string => `\\${code.toString(8).padStart(3, '0')}`

export const drawnFontPdf = (runs: readonly DrawnRun[]): Uint8Array<ArrayBuffer> => {
  const [regularFont, boldFont] = liberationFonts()
  const faces = { regular: glyphSet(regularFont ?? new Uint8Array()), bold: glyphSet(boldFont ?? new Uint8Array()) }
  const codes = new Map<string, number>()
  const procs: string[] = []
  const codeOf = (key: string): number => {
    const known = codes.get(key)
    if (known !== undefined) return known
    const [weight, char = ''] = [key.slice(0, 1), key.slice(1)]
    const glyph = (weight === 'b' ? faces.bold : faces.regular).get(char)
    procs.push(`1 0 0 0 0 0 d1\n${glyph ? `${lookalike(glyph)}\nh\nf` : ''}`)
    codes.set(key, procs.length - 1)
    return procs.length - 1
  }
  const advanceOf = (key: string): number => (key.slice(0, 1) === 'b' ? faces.bold : faces.regular).get(key.slice(1))?.advance ?? SPACE_ADVANCE
  const placed = (run: DrawnRun): PlacedGlyph[] =>
    run.cells.flatMap((cell, cellIndex) => {
      let at = cell.at
      return [...cell.text].map((char, index) => {
        const key = `${run.bold ? 'b' : 'r'}${char}`
        const glyph = { key, at, cellEnd: index === cell.text.length - 1 && cellIndex < run.cells.length - 1 }
        at += advanceOf(key)
        return glyph
      })
    })
  const content = runs
    .map(run => {
      const glyphs = placed(run)
      const origin = (glyph: PlacedGlyph | undefined) => `${run.size} 0 0 ${run.size} ${(run.x + (glyph?.at ?? 0) * run.size).toFixed(4)} ${run.y} Tm`
      const ops = [`BT /T1 1 Tf ${origin(glyphs[0])}`]
      for (let index = 0; index < glyphs.length; ) {
        const glyph = glyphs[index]
        const next = glyphs[index + 1]
        if (!glyph) break
        if (index === run.split) ops.push(`ET\nBT /T1 1 Tf ${origin(glyph)}`)
        const paired = next !== undefined && index + 1 !== run.split && (glyph.cellEnd || index % 4 === 1)
        if (paired) {
          const after = glyphs[index + 2]
          ops.push(`${(next.at - glyph.at - 1).toFixed(4)} Tc (${octal(codeOf(glyph.key))}${octal(codeOf(next.key))})Tj`)
          if (after && index + 2 !== run.split) ops.push(`${(after.at - glyph.at).toFixed(4)} 0 TD 0 Tc`)
          else ops.push('0 Tc')
          index += 2
          continue
        }
        ops.push(`(${octal(codeOf(glyph.key))})Tj`)
        if (next && index + 1 !== run.split) ops.push(`${(next.at - glyph.at).toFixed(4)} 0 TD`)
        index += 1
      }
      ops.push('ET')
      return ops.join('\n')
    })
    .join('\n')
  const procIds = procs.map((_, index) => 10 + index)
  const parts: PdfPart[] = [
    { id: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { id: 3, dict: '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 540 720] /Resources << /Font << /T1 5 0 R >> >> /Contents 6 0 R >>' },
    {
      id: 5,
      dict: `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 1 1] /FontMatrix [1 0 0 1 0 0] /FirstChar 0 /LastChar ${procs.length - 1} /Widths [${procs.map(() => '1').join(' ')}] /Encoding 7 0 R /CharProcs 8 0 R >>`,
    },
    { id: 6, dict: '<< /Filter /FlateDecode >>', stream: flate(content) },
    { id: 7, dict: `<< /Type /Encoding /Differences [0 ${procs.map((_, index) => `/g${index}`).join(' ')}] >>` },
    { id: 8, dict: `<< ${procIds.map((id, index) => `/g${index} ${id} 0 R`).join(' ')} >>` },
    ...procs.map((proc, index) => ({ id: procIds[index] ?? 0, dict: '<< /Filter /FlateDecode >>', stream: flate(proc) })),
  ]
  return buildPdf(parts)
}

const line = (x: number, y: number, size: number, text: string, extra: Partial<DrawnRun> = {}): DrawnRun => ({ x, y, size, cells: [{ text, at: 0 }], ...extra })

export const adobeSuratJalan = (): Uint8Array<ArrayBuffer> =>
  drawnFontPdf([
    line(59.4, 599.4, 9.4, 'CANTIGA', { bold: true, split: 6 }),
    line(59.4, 588.5, 7.3, 'Jl. Contoh Uji No. 1, Kota Uji · 0800-0000-0001'),
    line(379.3, 591.1, 14.5, 'SURAT JALAN', { bold: true }),
    line(59.4, 564.1, 8.1, 'No. Surat'),
    line(140.2, 564.1, 8.1, 'SJ/CNTG/12-2026/005', { bold: true }),
    line(59.4, 548.1, 8.1, 'Nomor Batch'),
    line(140.2, 548.1, 8.1, 'Batch 4 · 24 Nov 2026'),
    line(59.4, 523.1, 8.6, 'DARI (Pengirim)', { bold: true }),
    line(278.2, 523.1, 8.6, 'KEPADA (Penerima)', { bold: true }),
    line(59.4, 510.3, 8.1, 'Nama : CANTIGA'),
    line(278.2, 510.3, 8.1, 'Nama : Gudang Uji (Petugas Uji)'),
    {
      x: 64.9,
      y: 435.9,
      size: 8.1,
      bold: true,
      cells: [
        { text: 'No', at: 0 },
        { text: 'Nama Barang', at: 3.1 },
        { text: 'Jumlah', at: 19.4 },
        { text: 'Satuan', at: 24.8 },
        { text: 'Kardus', at: 30.3 },
        { text: 'Nomor PO', at: 36.6 },
      ],
    },
    line(70.1, 416.6, 8.1, '1'),
    line(90.1, 416.6, 7.7, 'Amino Grow 1000 ml'),
    line(219.8, 417.3, 7.3, '2'),
    line(260.3, 417.3, 7.3, 'Kardus 1, 3/5'),
    line(355.4, 416.6, 7.3, 'PO.0068/CNTG/FLEXO/2026'),
    line(59.4, 282.6, 8.1, 'Kurang 2 kardus'),
    line(59.4, 120.2, 6.8, 'SJ/CNTG/12-2026/005 · Asli – Penerima · Halaman 1 / 1'),
  ])
