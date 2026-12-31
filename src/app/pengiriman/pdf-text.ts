import { decompressSync } from 'fflate'
import { charProcOutline, matchShape, MIN_SHAPE_MATCH, type GlyphReference, type ShapeMatch } from './glyph-shapes'

export const PDF_NOT_PDF = 'Berkas ini bukan PDF.'

export const PDF_LOCKED = 'PDF terkunci password. Simpan ulang tanpa password.'

type PdfObject = { dict: string; data: Uint8Array | null }

type CMap = { codes: Map<number, string>; width: number }

type GlyphMetric = { step: number; ink: number }

type Font = { cmap: CMap | null; metrics: Map<number, GlyphMetric> | null }

type GlyphUse = { steps: Map<number, number[]>; sequence: number[] }

const byteString = (bytes: Uint8Array): string => {
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return text
}

const withoutLineEnd = (text: string, end: number): number => {
  if (text[end - 1] === '\n') return text[end - 2] === '\r' ? end - 2 : end - 1
  return text[end - 1] === '\r' ? end - 1 : end
}

const streamData = (bytes: Uint8Array, text: string, dict: string, keywordAt: number): { data: Uint8Array; end: number } => {
  let start = keywordAt + 'stream'.length
  if (text[start] === '\r') start += 1
  if (text[start] === '\n') start += 1
  const length = /\/Length\s+(\d+)(?!\d)(?!\s+\d+\s+R)/.exec(dict)
  if (length) {
    const stop = Math.min(bytes.length, start + Number(length[1]))
    return { data: bytes.subarray(start, stop), end: stop }
  }
  const keyword = text.indexOf('endstream', start)
  const end = keyword < 0 ? bytes.length : keyword
  return { data: bytes.subarray(start, Math.max(start, withoutLineEnd(text, end))), end }
}

const readObjects = (bytes: Uint8Array, text: string): Map<number, PdfObject> => {
  const objects = new Map<number, PdfObject>()
  const header = /(\d+)\s+\d+\s+obj\b/g
  for (let match = header.exec(text); match; match = header.exec(text)) {
    const bodyAt = match.index + match[0].length
    const close = text.indexOf('endobj', bodyAt)
    if (close < 0) break
    const keywordAt = text.indexOf('stream', bodyAt)
    if (keywordAt < 0 || keywordAt > close) {
      objects.set(Number(match[1]), { dict: text.slice(bodyAt, close), data: null })
      header.lastIndex = close
      continue
    }
    const dict = text.slice(bodyAt, keywordAt)
    const stream = streamData(bytes, text, dict, keywordAt)
    objects.set(Number(match[1]), { dict, data: stream.data })
    const after = text.indexOf('endobj', stream.end)
    header.lastIndex = after < 0 ? text.length : after
  }
  return objects
}

const decoded = (object: PdfObject | undefined): Uint8Array | null => {
  if (!object?.data) return null
  if (!/\/Filter/.test(object.dict)) return object.data
  if (!/\/FlateDecode/.test(object.dict) || /\/DecodeParms/.test(object.dict)) return null
  try {
    return decompressSync(object.data)
  } catch {
    return null
  }
}

const unpackObjectStreams = (objects: Map<number, PdfObject>): void => {
  for (const object of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(object.dict)) continue
    const data = decoded(object)
    if (!data) continue
    const text = byteString(data)
    const first = Number(/\/First\s+(\d+)/.exec(object.dict)?.[1] ?? 0)
    const pairs = text.slice(0, first).trim().split(/\s+/).map(Number)
    for (let at = 0; at + 1 < pairs.length; at += 2) {
      const id = pairs[at] ?? 0
      const start = first + (pairs[at + 1] ?? 0)
      const next = pairs[at + 3]
      const end = next === undefined ? text.length : first + next
      if (!objects.has(id)) objects.set(id, { dict: text.slice(start, end), data: null })
    }
  }
}

const balancedEnd = (text: string, start: number, open: string, close: string): number => {
  let depth = 0
  for (let at = start; at < text.length; at += 1) {
    if (text.startsWith(open, at)) {
      depth += 1
      at += open.length - 1
    } else if (text.startsWith(close, at)) {
      depth -= 1
      at += close.length - 1
      if (depth === 0) return at + 1
    }
  }
  return text.length
}

const dictValue = (dict: string, key: string): string | null => {
  const found = new RegExp(`/${key}(?=[\\s/<\\[(])\\s*`).exec(dict)
  if (!found) return null
  const start = found.index + found[0].length
  if (dict.startsWith('<<', start)) return dict.slice(start, balancedEnd(dict, start, '<<', '>>'))
  if (dict.startsWith('[', start)) return dict.slice(start, balancedEnd(dict, start, '[', ']'))
  return /^(\d+\s+\d+\s+R|\/[^\s/<>[\]()]+|[^\s/<>[\]()]+)/.exec(dict.slice(start))?.[1] ?? null
}

const refsIn = (value: string): number[] => [...value.matchAll(/(\d+)\s+\d+\s+R/g)].map(match => Number(match[1]))

const resolvedDict = (objects: Map<number, PdfObject>, value: string | null): string | null => {
  if (!value) return null
  if (value.startsWith('<<')) return value
  const [ref] = refsIn(value)
  return ref === undefined ? null : (objects.get(ref)?.dict ?? null)
}

const utf16 = (hex: string): string => {
  let text = ''
  for (let at = 0; at + 4 <= hex.length; at += 4) text += String.fromCharCode(parseInt(hex.slice(at, at + 4), 16))
  return text
}

const parseCMap = (source: string): CMap | null => {
  const codes = new Map<number, string>()
  let width = 1
  for (const [, block = ''] of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const [, code = '', target = ''] of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
      width = Math.max(width, code.length / 2)
      codes.set(parseInt(code, 16), utf16(target))
    }
  }
  for (const [, block = ''] of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const [, low = '', high = '', target = ''] of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]+>|\[[^\]]*\])/g)) {
      width = Math.max(width, low.length / 2)
      const from = parseInt(low, 16)
      const to = parseInt(high, 16)
      if (target.startsWith('[')) {
        ;[...target.matchAll(/<([0-9a-fA-F]+)>/g)].forEach(([, value = ''], offset) => codes.set(from + offset, utf16(value)))
        continue
      }
      const base = target.slice(1, -1)
      const last = parseInt(base.slice(-4), 16)
      for (let code = from; code <= to && code - from < 0x10000; code += 1) codes.set(code, utf16(base.slice(0, -4)) + String.fromCharCode(last + code - from))
    }
  }
  return codes.size > 0 ? { codes, width } : null
}

const PLAIN: Font = { cmap: null, metrics: null }

const codesIn = (bytes: readonly number[], font: Font | undefined): number[] => {
  const width = font?.cmap?.width ?? 1
  return Array.from({ length: Math.floor(bytes.length / width) }, (_, at) => bytes.slice(at * width, (at + 1) * width).reduce((code, byte) => code * 256 + byte, 0))
}

const decodeCodes = (codes: readonly number[], font: Font | undefined): string => {
  const cmap = font?.cmap
  return cmap ? codes.map(code => cmap.codes.get(code) ?? '').join('') : String.fromCharCode(...codes)
}

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }

const literalBytes = (body: string): number[] => {
  const bytes: number[] = []
  for (let at = 0; at < body.length; at += 1) {
    const char = body.charAt(at)
    if (char !== '\\') {
      bytes.push(char.charCodeAt(0) & 0xff)
      continue
    }
    const next = body.charAt((at += 1))
    if (next === '') break
    if (/[0-7]/.test(next)) {
      let octal = next
      while (octal.length < 3 && /[0-7]/.test(body.charAt(at + 1))) octal += body.charAt((at += 1))
      bytes.push(parseInt(octal, 8) & 0xff)
    } else if (next !== '\r' && next !== '\n') bytes.push((ESCAPES[next] ?? next).charCodeAt(0) & 0xff)
  }
  return bytes
}

const hexBytes = (body: string): number[] => {
  const clean = body.replace(/\s+/g, '')
  const bytes: number[] = []
  for (let at = 0; at < clean.length; at += 2) bytes.push(parseInt(`${clean.slice(at, at + 2)}0`.slice(0, 2), 16))
  return bytes
}

const TOKEN = /\/([^\s/[\]()<>]+)\s+([\d.]+)\s+Tf\b|\((?:\\[\s\S]|[^\\)])*\)|<(?!<)[0-9a-fA-F\s]*>|\[|\]|-?\d*\.?\d+|\b(?:T[jJdDmc]|ET|BT)\b|\bT\*|'|"/g

const SAME_LINE = 0.5

const SAME_LINE_EM = 0.35

const WORD_GAP = 0.3

const contentText = (content: string, fonts: Map<string, Font>): string => {
  let text = ''
  let font: Font | undefined
  let size = 10
  let scale = { x: 1, y: 1 }
  let line = { x: 0, y: 0 }
  let shown = { x: 0, length: 0, end: null as number | null }
  let cursor = 0
  let spacing = 0
  let step = 0
  let inArray = false
  let lastY: number | null = null
  let ended: { x: number; y: number } | null = null
  const numbers: number[] = []
  const em = () => size * Math.abs(scale.x)
  const sameLine = (y: number, previous: number) => Math.abs(y - previous) <= Math.max(SAME_LINE, SAME_LINE_EM * em())
  const shownEnd = () => shown.end ?? shown.x + Math.max(step, shown.length * 0.5 * em())
  const measuredRun = (codes: readonly number[], metrics: Map<number, GlyphMetric>): string | null => {
    const glyphs = codes.map(code => metrics.get(code))
    if (glyphs.length === 0 || glyphs.some(glyph => glyph === undefined)) return null
    const start = cursor
    let piece = ''
    let inkEnd: number | null = null
    codes.forEach((code, at) => {
      const glyph = glyphs[at] ?? { step: 0, ink: 0 }
      if (inkEnd !== null && cursor - inkEnd > WORD_GAP * em()) piece += ' '
      piece += decodeCodes([code], font)
      inkEnd = cursor + glyph.ink * em()
      cursor += (glyph.step * size + spacing) * Math.abs(scale.x)
    })
    shown = { x: start, length: piece.length, end: inkEnd }
    return piece
  }
  const show = (bytes: number[]) => {
    if (ended) text += '\n'
    ended = null
    const codes = codesIn(bytes, font)
    const measured = font?.metrics ? measuredRun(codes, font.metrics) : null
    if (measured !== null) {
      text += measured
      return
    }
    const piece = decodeCodes(codes, font)
    text += piece
    shown = { x: cursor, length: piece.length, end: null }
  }
  const gapSpace = (x: number, end: number) => {
    if (x - end > WORD_GAP * em() || x < shown.x) text += ' '
  }
  const resume = (x: number, y: number) => {
    if (!ended) return
    if (!sameLine(y, ended.y)) text += '\n'
    else if (x - ended.x > WORD_GAP * em()) text += ' '
    ended = null
  }
  for (const match of content.matchAll(TOKEN)) {
    const token = match[0]
    if (match[1]) {
      font = fonts.get(match[1])
      size = Math.abs(Number(match[2])) || 10
      continue
    }
    if (token === '[') inArray = true
    else if (token === ']') inArray = false
    else if (token.startsWith('(')) show(literalBytes(token.slice(1, -1)))
    else if (token.startsWith('<')) show(hexBytes(token.slice(1, -1)))
    else if (/^-?\d*\.?\d+$/.test(token)) {
      if (inArray) {
        if (Number(token) < -200) text += ' '
        cursor -= (Number(token) / 1000) * em()
      } else {
        numbers.push(Number(token))
        if (numbers.length > 6) numbers.shift()
      }
      continue
    } else if (token === 'Tc') spacing = numbers.at(-1) ?? 0
    else if (token === 'Td' || token === 'TD') {
      const [x = 0, y = 0] = numbers.slice(-2)
      const end = shownEnd()
      line = { x: line.x + x * scale.x, y: line.y + y * scale.y }
      cursor = line.x
      step = Math.abs(x * scale.x)
      if (ended) resume(line.x, line.y)
      else if (Math.abs(y) > 0.01) text += '\n'
      else if (shown.end !== null) gapSpace(line.x, end)
      else if (x > size * 1.5 || x < 0) text += ' '
    } else if (token === 'Tm') {
      const [a = 1, , , d = 1, e = 0, f = 0] = numbers.slice(-6)
      const end = shownEnd()
      scale = { x: a || 1, y: d || 1 }
      line = { x: e, y: f }
      cursor = e
      if (ended) resume(e, f)
      else if (lastY !== null && !sameLine(f, lastY)) text += '\n'
      else if (lastY !== null && shown.end !== null) gapSpace(e, end)
      else if (lastY !== null) text += ' '
      lastY = f
    } else if (token === 'T*' || token === "'" || token === '"') text += '\n'
    else if (token === 'BT') {
      line = { x: 0, y: 0 }
      cursor = 0
      scale = { x: 1, y: 1 }
    } else if (token === 'ET') {
      ended = { x: shownEnd(), y: line.y }
      lastY = null
    }
    numbers.length = 0
  }
  return ended ? `${text}\n` : text
}

const pageContent = (objects: Map<number, PdfObject>, page: PdfObject): string =>
  refsIn(dictValue(page.dict, 'Contents') ?? '')
    .map(ref => decoded(objects.get(ref)))
    .map(data => (data ? byteString(data) : ''))
    .join('\n')

const glyphUses = (objects: Map<number, PdfObject>, pages: readonly PdfObject[]): Map<number, GlyphUse> => {
  const uses = new Map<number, GlyphUse>()
  for (const page of pages) {
    const names = refEntries(resolvedDict(objects, dictValue(pageResources(objects, page), 'Font')) ?? '')
    let use: GlyphUse | undefined
    let size = 1
    let lastCode: number | null = null
    const numbers: number[] = []
    for (const match of pageContent(objects, page).matchAll(TOKEN)) {
      const token = match[0]
      if (match[1]) {
        const id = names.get(match[1])
        use = id === undefined ? undefined : (uses.get(id) ?? uses.set(id, { steps: new Map(), sequence: [] }).get(id))
        size = Math.abs(Number(match[2])) || 1
        lastCode = null
        continue
      }
      if (token.startsWith('(') || token.startsWith('<')) {
        const bytes = token.startsWith('(') ? literalBytes(token.slice(1, -1)) : hexBytes(token.slice(1, -1))
        use?.sequence.push(...bytes)
        lastCode = bytes.length === 1 ? (bytes[0] ?? null) : null
        continue
      }
      if (/^-?\d*\.?\d+$/.test(token)) {
        numbers.push(Number(token))
        continue
      }
      if (token === 'Td' || token === 'TD') {
        const [x = 0, y = 0] = numbers.slice(-2)
        if (use && lastCode !== null && Math.abs(y) < 0.01 && x > 0) use.steps.set(lastCode, [...(use.steps.get(lastCode) ?? []), x / size])
        if (Math.abs(y) >= 0.01) use?.sequence.push(-1)
        lastCode = null
      } else if (token === 'ET' || token === 'Tm' || token === 'T*') {
        use?.sequence.push(-1)
        lastCode = null
      }
      numbers.length = 0
    }
  }
  return uses
}

const pageList = (objects: Map<number, PdfObject>): PdfObject[] => {
  const ordered: PdfObject[] = []
  const seen = new Set<number>()
  const visit = (id: number) => {
    if (seen.has(id)) return
    seen.add(id)
    const node = objects.get(id)
    if (!node) return
    if (/\/Type\s*\/Pages\b/.test(node.dict)) refsIn(dictValue(node.dict, 'Kids') ?? '').forEach(visit)
    else if (/\/Type\s*\/Page(?![s\w])/.test(node.dict)) ordered.push(node)
  }
  for (const [id, object] of objects) if (/\/Type\s*\/Pages\b/.test(object.dict) && !/\/Parent\b/.test(object.dict)) visit(id)
  if (ordered.length > 0) return ordered
  return [...objects.values()].filter(object => /\/Type\s*\/Page(?![s\w])/.test(object.dict))
}

const pageResources = (objects: Map<number, PdfObject>, page: PdfObject): string => {
  let node: PdfObject | undefined = page
  for (let depth = 0; node && depth < 32; depth += 1) {
    const resources = resolvedDict(objects, dictValue(node.dict, 'Resources'))
    if (resources) return resources
    const [parent] = refsIn(dictValue(node.dict, 'Parent') ?? '')
    node = parent === undefined ? undefined : objects.get(parent)
  }
  return ''
}

const refEntries = (dict: string): Map<string, number> =>
  new Map([...dict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)].map(([, name = '', ref = '']) => [name, Number(ref)]))

const differences = (encoding: string): Map<number, string> => {
  const names = new Map<number, string>()
  let code = 0
  for (const [, name, number] of (dictValue(encoding, 'Differences') ?? '').matchAll(/\/([^\s/<>[\]()]+)|(-?\d+)/g)) {
    if (number !== undefined) code = Number(number)
    else if (name !== undefined) names.set(code++, name)
  }
  return names
}

const resolvedArray = (objects: Map<number, PdfObject>, value: string | null): number[] => {
  if (!value) return []
  const [ref] = value.startsWith('[') ? [] : refsIn(value)
  const array = ref === undefined ? value : (objects.get(ref)?.dict ?? '')
  return [...array.matchAll(/-?\d*\.?\d+/g)].map(match => Number(match[0]))
}

const glyphSteps = (objects: Map<number, PdfObject>, dict: string): Map<number, number> => {
  const firstChar = Number(dictValue(dict, 'FirstChar') ?? 0)
  const [xScale = 0.001] = resolvedArray(objects, dictValue(dict, 'FontMatrix'))
  return new Map(resolvedArray(objects, dictValue(dict, 'Widths')).map((width, at) => [firstChar + at, width * xScale]))
}

const isDrawnFont = (dict: string): boolean => /\/Subtype\s*\/Type3\b/.test(dict) && dictValue(dict, 'ToUnicode') === null

const stemByContext = (code: number, matches: Map<number, ShapeMatch>, sequence: readonly number[]): string => {
  let lower = 0
  let upper = 0
  sequence.forEach((value, at) => {
    if (value !== code) return
    for (const neighbour of [sequence[at - 1], sequence[at + 1]]) {
      const char = neighbour === undefined || neighbour < 0 ? '' : (matches.get(neighbour)?.char ?? '')
      if (/[a-z]/.test(char)) lower += 1
      else if (/[A-Z]/.test(char)) upper += 1
    }
  })
  if (lower === upper) return matches.get(code)?.char ?? ''
  return lower > upper ? 'l' : 'I'
}

const drawnFont = (objects: Map<number, PdfObject>, dict: string, reference: GlyphReference, use: GlyphUse | undefined): Font => {
  const procs = refEntries(resolvedDict(objects, dictValue(dict, 'CharProcs')) ?? '')
  const matches = new Map<number, ShapeMatch>()
  for (const [code, name] of differences(resolvedDict(objects, dictValue(dict, 'Encoding')) ?? '')) {
    const proc = procs.get(name)
    const data = proc === undefined ? null : decoded(objects.get(proc))
    const outline = data ? charProcOutline(byteString(data)) : null
    if (!outline) return PLAIN
    matches.set(code, matchShape(outline, reference, use?.steps.get(code) ?? []))
  }
  const codes = new Map<number, string>()
  const metrics = new Map<number, GlyphMetric>()
  const steps = glyphSteps(objects, dict)
  for (const [code, match] of matches) {
    codes.set(code, match.score < MIN_SHAPE_MATCH ? '' : match.stem ? stemByContext(code, matches, use?.sequence ?? []) : match.char)
    const step = steps.get(code)
    if (step !== undefined) metrics.set(code, { step, ink: match.advance ?? step })
  }
  return codes.size > 0 ? { cmap: { codes, width: 1 }, metrics } : PLAIN
}

const cidWidths = (source: string): Map<number, number> => {
  const widths = new Map<number, number>()
  for (const [, first = '', list, last = '', width = ''] of source.matchAll(/(\d+)\s*(?:\[([^\]]*)\]|\s(\d+)\s+(-?\d*\.?\d+))/g)) {
    const from = Number(first)
    if (list !== undefined) [...list.matchAll(/-?\d*\.?\d+/g)].forEach(([value], at) => widths.set(from + at, Number(value)))
    else for (let code = from; code <= Math.min(Number(last), 0xffff); code += 1) widths.set(code, Number(width))
  }
  return widths
}

const cidMetrics = (objects: Map<number, PdfObject>, dict: string, cmap: CMap | null): Map<number, GlyphMetric> | null => {
  if (cmap?.width !== 2 || dictValue(dict, 'Encoding') !== '/Identity-H') return null
  const [listed] = refsIn(dictValue(dict, 'DescendantFonts') ?? '')
  const target = listed === undefined ? '' : (objects.get(listed)?.dict ?? '')
  const [nested] = target.trim().startsWith('[') ? refsIn(target) : []
  const descendant = nested === undefined ? target : (objects.get(nested)?.dict ?? '')
  const written = dictValue(descendant, 'W')
  if (!written) return null
  const [ref] = written.startsWith('[') ? [] : refsIn(written)
  const array = ref === undefined ? written : (objects.get(ref)?.dict ?? '')
  const widths = cidWidths(array.trim().slice(1, -1))
  const standard = Number(dictValue(descendant, 'DW') ?? 1000)
  return new Map(
    [...cmap.codes.keys()].map(code => {
      const step = (widths.get(code) ?? standard) / 1000
      return [code, { step, ink: step }]
    }),
  )
}

const fontOf = (objects: Map<number, PdfObject>, dict: string, reference: GlyphReference | null, use: GlyphUse | undefined): Font => {
  const [cmapRef] = refsIn(dictValue(dict, 'ToUnicode') ?? '')
  const data = cmapRef === undefined ? null : decoded(objects.get(cmapRef))
  if (data) {
    const cmap = parseCMap(byteString(data))
    return { cmap, metrics: cidMetrics(objects, dict, cmap) }
  }
  return reference && isDrawnFont(dict) ? drawnFont(objects, dict, reference, use) : PLAIN
}

const pageFonts = (objects: Map<number, PdfObject>, resources: string, cache: Map<number, Font>, reference: GlyphReference | null, uses: Map<number, GlyphUse>): Map<string, Font> => {
  const fonts = new Map<string, Font>()
  for (const [name, id] of refEntries(resolvedDict(objects, dictValue(resources, 'Font')) ?? '')) {
    if (!cache.has(id)) cache.set(id, fontOf(objects, objects.get(id)?.dict ?? '', reference, uses.get(id)))
    fonts.set(name, cache.get(id) ?? PLAIN)
  }
  return fonts
}

export type PdfText = { text: string; pages: number; drawnFonts: boolean }

export const readPdf = (bytes: Uint8Array, reference: GlyphReference | null = null): PdfText => {
  if (!byteString(bytes.subarray(0, 1024)).includes('%PDF')) throw new Error(PDF_NOT_PDF)
  const text = byteString(bytes)
  if (/\/Encrypt\b/.test(text.slice(Math.max(0, text.length - 4096)))) throw new Error(PDF_LOCKED)
  const objects = readObjects(bytes, text)
  unpackObjectStreams(objects)
  const cache = new Map<number, Font>()
  const pages = pageList(objects)
  const uses = reference ? glyphUses(objects, pages) : new Map<number, GlyphUse>()
  const pageTexts = pages.map(page => `${contentText(pageContent(objects, page), pageFonts(objects, pageResources(objects, page), cache, reference, uses))}\f`)
  const drawnFonts = [...objects.values()].some(object => /\/Type\s*\/Font\b/.test(object.dict) && isDrawnFont(object.dict))
  return { text: pageTexts.join(''), pages: pages.length, drawnFonts }
}
