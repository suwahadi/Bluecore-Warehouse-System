import { decompressSync } from 'fflate'

export const PDF_NOT_PDF = 'Berkas ini bukan PDF.'

export const PDF_LOCKED = 'PDF terkunci password. Simpan ulang tanpa password.'

type PdfObject = { dict: string; data: Uint8Array | null }

type CMap = { codes: Map<number, string>; width: number }

type Font = { cmap: CMap | null }

const MIN_IMAGE_SIDE = 400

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

const decodeBytes = (bytes: readonly number[], font: Font | undefined): string => {
  const cmap = font?.cmap
  if (!cmap) return String.fromCharCode(...bytes)
  let text = ''
  for (let at = 0; at + cmap.width <= bytes.length; at += cmap.width) {
    let code = 0
    for (let part = 0; part < cmap.width; part += 1) code = code * 256 + (bytes[at + part] ?? 0)
    text += cmap.codes.get(code) ?? ''
  }
  return text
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

const TOKEN = /\/([^\s/[\]()<>]+)\s+([\d.]+)\s+Tf\b|\((?:\\[\s\S]|[^\\)])*\)|<(?!<)[0-9a-fA-F\s]*>|\[|\]|-?\d*\.?\d+|\b(?:T[jJdDm]|ET|BT)\b|\bT\*|'|"/g

const contentText = (content: string, fonts: Map<string, Font>): string => {
  let text = ''
  let font: Font | undefined
  let size = 10
  let inArray = false
  let lastY: number | null = null
  const numbers: number[] = []
  for (const match of content.matchAll(TOKEN)) {
    const token = match[0]
    if (match[1]) {
      font = fonts.get(match[1])
      size = Math.abs(Number(match[2])) || 10
      continue
    }
    if (token === '[') inArray = true
    else if (token === ']') inArray = false
    else if (token.startsWith('(')) text += decodeBytes(literalBytes(token.slice(1, -1)), font)
    else if (token.startsWith('<')) text += decodeBytes(hexBytes(token.slice(1, -1)), font)
    else if (/^-?\d*\.?\d+$/.test(token)) {
      if (inArray) {
        if (Number(token) < -200) text += ' '
      } else {
        numbers.push(Number(token))
        if (numbers.length > 6) numbers.shift()
      }
      continue
    } else if (token === 'Td' || token === 'TD') {
      const [x = 0, y = 0] = numbers.slice(-2)
      if (Math.abs(y) > 0.01) text += '\n'
      else if (x > size * 1.5 || x < 0) text += ' '
    } else if (token === 'Tm') {
      const y = numbers.at(-1) ?? 0
      if (lastY !== null && Math.abs(y - lastY) > 0.5) text += '\n'
      else if (lastY !== null) text += ' '
      lastY = y
    } else if (token === 'T*' || token === "'" || token === '"') text += '\n'
    else if (token === 'ET') {
      text += '\n'
      lastY = null
    }
    numbers.length = 0
  }
  return text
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

const pageFonts = (objects: Map<number, PdfObject>, resources: string, cache: Map<number, Font>): Map<string, Font> => {
  const fonts = new Map<string, Font>()
  const fontDict = resolvedDict(objects, dictValue(resources, 'Font')) ?? ''
  for (const [, name = '', ref = ''] of fontDict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
    const id = Number(ref)
    if (!cache.has(id)) {
      const [cmapRef] = refsIn(dictValue(objects.get(id)?.dict ?? '', 'ToUnicode') ?? '')
      const data = cmapRef === undefined ? null : decoded(objects.get(cmapRef))
      cache.set(id, { cmap: data ? parseCMap(byteString(data)) : null })
    }
    fonts.set(name, cache.get(id) ?? { cmap: null })
  }
  return fonts
}

const pageImages = (objects: Map<number, PdfObject>): Uint8Array[] =>
  [...objects.values()].flatMap(object => {
    if (!object.data || !/\/Subtype\s*\/Image\b/.test(object.dict) || !/\/DCTDecode\b/.test(object.dict)) return []
    const width = Number(/\/Width\s+(\d+)/.exec(object.dict)?.[1] ?? 0)
    const height = Number(/\/Height\s+(\d+)/.exec(object.dict)?.[1] ?? 0)
    return width >= MIN_IMAGE_SIDE && height >= MIN_IMAGE_SIDE ? [object.data] : []
  })

export const readPdf = (bytes: Uint8Array): { text: string; pages: number; images: Uint8Array[] } => {
  if (!byteString(bytes.subarray(0, 1024)).includes('%PDF')) throw new Error(PDF_NOT_PDF)
  const text = byteString(bytes)
  if (/\/Encrypt\b/.test(text.slice(Math.max(0, text.length - 4096)))) throw new Error(PDF_LOCKED)
  const objects = readObjects(bytes, text)
  unpackObjectStreams(objects)
  const cache = new Map<number, Font>()
  const pages = pageList(objects)
  const pageTexts = pages.map(page => {
    const fonts = pageFonts(objects, pageResources(objects, page), cache)
    const contents = refsIn(dictValue(page.dict, 'Contents') ?? '')
      .map(ref => decoded(objects.get(ref)))
      .map(data => (data ? byteString(data) : ''))
      .join('\n')
    return `${contentText(contents, fonts)}\f`
  })
  return { text: pageTexts.join(''), pages: pages.length, images: pageImages(objects) }
}
