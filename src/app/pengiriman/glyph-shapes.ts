type Point = { x: number; y: number }

export type Outline = Point[][]

export type TrueTypeGlyph = { char: string; advance: number; outline: Outline }

export type GlyphShape = { char: string; advance: number; contours: number; mask: Uint8Array }

export type GlyphReference = readonly GlyphShape[]

const COLUMNS = 36

const ROWS = 39

const LEFT = -0.1

const RIGHT = 1.1

const BOTTOM = -0.3

const TOP = 1

const CURVE_STEPS = 6

export const MIN_SHAPE_MATCH = 0.3

const WIDTH_TOLERANCE = 0.015

const SHAPE_CHARS = [...Array.from({ length: 0x7e - 0x20 }, (_, offset) => String.fromCharCode(0x21 + offset)), '–', '—', '·']

const rasterize = (outline: Outline): Uint8Array => {
  const mask = new Uint8Array(COLUMNS * ROWS)
  const edges = outline.flatMap(contour => contour.map((from, index) => [from, contour[(index + 1) % contour.length] ?? from] as const))
  for (let row = 0; row < ROWS; row += 1) {
    const y = BOTTOM + ((row + 0.5) * (TOP - BOTTOM)) / ROWS
    const crossings = edges
      .filter(([from, to]) => from.y <= y !== to.y <= y)
      .map(([from, to]) => ({ x: from.x + ((y - from.y) * (to.x - from.x)) / (to.y - from.y), turn: to.y > from.y ? 1 : -1 }))
      .sort((first, second) => first.x - second.x)
    for (let column = 0; column < COLUMNS; column += 1) {
      const x = LEFT + ((column + 0.5) * (RIGHT - LEFT)) / COLUMNS
      let winding = 0
      for (const crossing of crossings) {
        if (crossing.x > x) break
        winding += crossing.turn
      }
      if (winding !== 0) mask[row * COLUMNS + column] = 1
    }
  }
  return mask
}

const similarity = (first: Uint8Array, second: Uint8Array): number => {
  let both = 0
  let either = 0
  for (let at = 0; at < first.length; at += 1) {
    const a = first[at] ?? 0
    const b = second[at] ?? 0
    both += a & b
    either += a | b
  }
  return either === 0 ? 0 : both / either
}

const quadratic = (from: Point, control: Point, to: Point): Point[] =>
  Array.from({ length: CURVE_STEPS }, (_, step) => {
    const t = (step + 1) / CURVE_STEPS
    const u = 1 - t
    return { x: u * u * from.x + 2 * u * t * control.x + t * t * to.x, y: u * u * from.y + 2 * u * t * control.y + t * t * to.y }
  })

const cubic = (from: Point, first: Point, second: Point, to: Point): Point[] =>
  Array.from({ length: CURVE_STEPS }, (_, step) => {
    const t = (step + 1) / CURVE_STEPS
    const u = 1 - t
    return {
      x: u * u * u * from.x + 3 * u * u * t * first.x + 3 * u * t * t * second.x + t * t * t * to.x,
      y: u * u * u * from.y + 3 * u * u * t * first.y + 3 * u * t * t * second.y + t * t * t * to.y,
    }
  })

type Glyf = { points: Array<Point & { on: boolean }>; ends: number[] }

const quadraticContour = (points: ReadonlyArray<Point & { on: boolean }>): Point[] => {
  if (points.length === 0) return []
  const startIndex = points.findIndex(point => point.on)
  const first = points[0] ?? { x: 0, y: 0, on: true }
  const last = points[points.length - 1] ?? first
  const start: Point = startIndex >= 0 ? (points[startIndex] ?? first) : { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 }
  const ordered = startIndex >= 0 ? [...points.slice(startIndex + 1), ...points.slice(0, startIndex + 1)] : [...points, first]
  const contour: Point[] = [start]
  let current = start
  let control: Point | null = null
  for (const point of ordered) {
    if (point.on) {
      contour.push(...(control ? quadratic(current, control, point) : [point]))
      current = point
      control = null
    } else if (control) {
      const middle = { x: (control.x + point.x) / 2, y: (control.y + point.y) / 2 }
      contour.push(...quadratic(current, control, middle))
      current = middle
      control = point
    } else control = point
  }
  if (control) contour.push(...quadratic(current, control, start))
  return contour
}

export const trueTypeGlyphs = (bytes: Uint8Array): TrueTypeGlyph[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tables = new Map<string, number>()
  for (let at = 12; at < 12 + view.getUint16(4) * 16; at += 16) tables.set(String.fromCharCode(...bytes.subarray(at, at + 4)), view.getUint32(at + 8))
  const table = (tag: string): number => tables.get(tag) ?? 0
  const unitsPerEm = view.getUint16(table('head') + 18)
  const longLoca = view.getInt16(table('head') + 50) === 1
  const glyphCount = view.getUint16(table('maxp') + 4)
  const locaAt = table('loca')
  const offsetOf = (glyph: number): number => (longLoca ? view.getUint32(locaAt + glyph * 4) : view.getUint16(locaAt + glyph * 2) * 2)
  const glyphIndex = (code: number): number => {
    const cmapAt = table('cmap')
    for (let record = 0; record < view.getUint16(cmapAt + 2); record += 1) {
      const recordAt = cmapAt + 4 + record * 8
      if (view.getUint16(recordAt) !== 3 || view.getUint16(recordAt + 2) !== 1) continue
      const subtable = cmapAt + view.getUint32(recordAt + 4)
      const segments = view.getUint16(subtable + 6) / 2
      const endsAt = subtable + 14
      const startsAt = endsAt + segments * 2 + 2
      const deltasAt = startsAt + segments * 2
      const rangesAt = deltasAt + segments * 2
      for (let segment = 0; segment < segments; segment += 1) {
        if (code > view.getUint16(endsAt + segment * 2) || code < view.getUint16(startsAt + segment * 2)) continue
        const rangeOffset = view.getUint16(rangesAt + segment * 2)
        const delta = view.getInt16(deltasAt + segment * 2)
        if (rangeOffset === 0) return (code + delta) & 0xffff
        const glyph = view.getUint16(rangesAt + segment * 2 + rangeOffset + (code - view.getUint16(startsAt + segment * 2)) * 2)
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff
      }
    }
    return 0
  }
  const glyf = (glyph: number, depth = 0): Glyf => {
    const empty: Glyf = { points: [], ends: [] }
    if (glyph <= 0 || glyph >= glyphCount || depth > 4 || offsetOf(glyph) === offsetOf(glyph + 1)) return empty
    const at = table('glyf') + offsetOf(glyph)
    const contours = view.getInt16(at)
    if (contours < 0) {
      const combined: Glyf = { points: [], ends: [] }
      let cursor = at + 10
      for (let more = true; more; ) {
        const flags = view.getUint16(cursor)
        const part = glyf(view.getUint16(cursor + 2), depth + 1)
        const words = (flags & 1) !== 0
        const dx = words ? view.getInt16(cursor + 4) : view.getInt8(cursor + 4)
        const dy = words ? view.getInt16(cursor + 6) : view.getInt8(cursor + 5)
        cursor += words ? 8 : 6
        cursor += (flags & 8) !== 0 ? 2 : (flags & 0x40) !== 0 ? 4 : (flags & 0x80) !== 0 ? 8 : 0
        const base = combined.points.length
        combined.points.push(...part.points.map(point => ({ ...point, x: point.x + dx, y: point.y + dy })))
        combined.ends.push(...part.ends.map(end => end + base))
        more = (flags & 0x20) !== 0
      }
      return combined
    }
    const ends = Array.from({ length: contours }, (_, index) => view.getUint16(at + 10 + index * 2))
    const count = (ends[ends.length - 1] ?? -1) + 1
    let cursor = at + 10 + contours * 2
    cursor += 2 + view.getUint16(cursor)
    const flags: number[] = []
    while (flags.length < count) {
      const flag = view.getUint8(cursor++)
      flags.push(flag)
      if ((flag & 8) !== 0) for (let repeat = view.getUint8(cursor++); repeat > 0; repeat -= 1) flags.push(flag)
    }
    const axis = (shortBit: number, sameBit: number): number[] => {
      let value = 0
      return flags.slice(0, count).map(flag => {
        if ((flag & shortBit) !== 0) value += (flag & sameBit) !== 0 ? view.getUint8(cursor++) : -view.getUint8(cursor++)
        else if ((flag & sameBit) === 0) {
          value += view.getInt16(cursor)
          cursor += 2
        }
        return value
      })
    }
    const xs = axis(2, 16)
    const ys = axis(4, 32)
    return { points: xs.map((x, index) => ({ x, y: ys[index] ?? 0, on: ((flags[index] ?? 0) & 1) !== 0 })), ends }
  }
  const metricsAt = table('hmtx')
  const metricCount = view.getUint16(table('hhea') + 34)
  const advanceOf = (glyph: number): number => view.getUint16(metricsAt + Math.min(glyph, metricCount - 1) * 4) / unitsPerEm
  return SHAPE_CHARS.flatMap(char => {
    const glyph = glyphIndex(char.charCodeAt(0))
    const { points, ends } = glyf(glyph)
    if (points.length === 0) return []
    const scaled = points.map(point => ({ ...point, x: point.x / unitsPerEm, y: point.y / unitsPerEm }))
    const outline = ends.map((end, index) => quadraticContour(scaled.slice(index === 0 ? 0 : (ends[index - 1] ?? -1) + 1, end + 1)))
    return [{ char, advance: advanceOf(glyph), outline }]
  })
}

export const glyphReference = (fonts: readonly Uint8Array[]): GlyphReference =>
  fonts.flatMap(trueTypeGlyphs).map(({ char, advance, outline }) => ({ char, advance, contours: outline.length, mask: rasterize(outline) }))

const PROC_TOKEN = /-?\d*\.?\d+(?:[eE]-?\d+)?|[A-Za-z*'"]+/g

const transform = (matrix: readonly number[], x: number, y: number): Point => ({
  x: (matrix[0] ?? 1) * x + (matrix[2] ?? 0) * y + (matrix[4] ?? 0),
  y: (matrix[1] ?? 0) * x + (matrix[3] ?? 1) * y + (matrix[5] ?? 0),
})

const multiply = (inner: readonly number[], outer: readonly number[]): number[] => {
  const [a = 1, b = 0, c = 0, d = 1, e = 0, f = 0] = inner
  const [p = 1, q = 0, r = 0, s = 1, t = 0, u = 0] = outer
  return [a * p + b * r, a * q + b * s, c * p + d * r, c * q + d * s, e * p + f * r + t, e * q + f * s + u]
}

export const charProcOutline = (content: string): Outline | null => {
  if (/\bBI\b/.test(content)) return null
  const filled: Outline = []
  let path: Outline = []
  let contour: Point[] = []
  let current: Point = { x: 0, y: 0 }
  let matrix = [1, 0, 0, 1, 0, 0]
  const saved: number[][] = []
  const numbers: number[] = []
  const closeContour = () => {
    if (contour.length > 1) path.push(contour)
    contour = []
  }
  const point = (x: number, y: number): Point => transform(matrix, x, y)
  for (const [token] of content.matchAll(PROC_TOKEN)) {
    if (/^-?\d*\.?\d+/.test(token)) {
      numbers.push(Number(token))
      continue
    }
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = numbers.slice(-6)
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = numbers.slice(-6)
    if (token === 'q') saved.push(matrix)
    else if (token === 'Q') matrix = saved.pop() ?? [1, 0, 0, 1, 0, 0]
    else if (token === 'cm') matrix = multiply([a, b, c, d, e, f], matrix)
    else if (token === 'm') {
      closeContour()
      const [x = 0, y = 0] = numbers.slice(-2)
      current = point(x, y)
      contour = [current]
    } else if (token === 'l') {
      const [x = 0, y = 0] = numbers.slice(-2)
      current = point(x, y)
      contour.push(current)
    } else if (token === 'c') {
      const to = point(x3, y3)
      contour.push(...cubic(current, point(x1, y1), point(x2, y2), to))
      current = to
    } else if (token === 'v' || token === 'y') {
      const [p1 = 0, p2 = 0, p3 = 0, p4 = 0] = numbers.slice(-4)
      const to = point(p3, p4)
      contour.push(...(token === 'v' ? cubic(current, current, point(p1, p2), to) : cubic(current, point(p1, p2), to, to)))
      current = to
    } else if (token === 'h') closeContour()
    else if (token === 're') {
      closeContour()
      const [x = 0, y = 0, width = 0, height = 0] = numbers.slice(-4)
      path.push([point(x, y), point(x + width, y), point(x + width, y + height), point(x, y + height)])
    } else if (/^(?:f\*?|F|B\*?|b\*?)$/.test(token)) {
      closeContour()
      filled.push(...path)
      path = []
    } else if (/^(?:n|S|s)$/.test(token)) {
      contour = []
      path = []
    }
    numbers.length = 0
  }
  return filled
}

const STEM_CHARS = new Set(['I', 'l'])

export type ShapeMatch = { char: string; score: number; stem: boolean; advance: number | null }

const bestOf = (mask: Uint8Array, shapes: readonly GlyphShape[]): { char: string; score: number; advance: number | null } => {
  let best: { char: string; score: number; advance: number | null } = { char: '', score: 0, advance: null }
  for (const shape of shapes) {
    const score = similarity(mask, shape.mask)
    if (score > best.score) best = { char: shape.char, score, advance: shape.advance }
  }
  return best
}

export const matchShape = (outline: Outline, reference: GlyphReference, steps: readonly number[] = []): ShapeMatch => {
  if (outline.length === 0) return { char: ' ', score: 1, stem: false, advance: null }
  const mask = rasterize(outline)
  const sameContours = (shapes: GlyphReference): GlyphReference => {
    const same = shapes.filter(shape => shape.contours === outline.length)
    return same.length > 0 ? same : shapes
  }
  const widthFits = sameContours(reference.filter(shape => steps.some(step => Math.abs(step - shape.advance) <= WIDTH_TOLERANCE)))
  const fitted = widthFits.length > 0 ? bestOf(mask, widthFits) : null
  const candidates = fitted && fitted.score >= MIN_SHAPE_MATCH ? widthFits : sameContours(reference)
  const best = fitted && candidates === widthFits ? fitted : bestOf(mask, candidates)
  const stem = STEM_CHARS.has(best.char) && [...STEM_CHARS].every(char => candidates.some(shape => shape.char === char))
  return { ...best, stem }
}
