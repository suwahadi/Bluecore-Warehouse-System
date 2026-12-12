import { test } from 'node:test'
import assert from 'node:assert/strict'
import { charProcOutline, glyphReference, matchShape, trueTypeGlyphs, type Outline } from '@/app/pengiriman/glyph-shapes'
import { liberationFonts } from '../support/drawn-font-pdf'

const fonts = liberationFonts()

const reference = glyphReference(fonts)

const regular = new Map(trueTypeGlyphs(fonts[0] ?? new Uint8Array()).map(glyph => [glyph.char, glyph]))

const drawnProc = (outline: Outline): string =>
  `1 0 0 0 0 0 d1\nq 1 0 0 1 0.004 0 cm\n${outline.map(contour => contour.map((point, index) => `${(point.x * 0.97).toFixed(4)} ${(point.y * 0.99).toFixed(4)} ${index === 0 ? 'm' : 'l'}`).join('\n')).join('\nh\n')}\nh\nf\nQ`

const drawnGlyph = (char: string) => {
  const glyph = regular.get(char)
  assert.ok(glyph, char)
  const outline = charProcOutline(drawnProc(glyph.outline))
  assert.ok(outline, char)
  return { outline, advance: glyph.advance }
}

test('huruf, angka, dan tanda baca surat jalan dikenali dari bentuk vektornya dan lebar langkahnya', () => {
  for (const char of 'SURATJALNsj/CNTG12-2026/005PO.0068FLEXOKardus3/5JumlahNmBg:,()') {
    const { outline, advance } = drawnGlyph(char)
    assert.equal(matchShape(outline, reference, [advance]).char, char)
  }
})

test('l kecil dibedakan dari I besar lewat lebar langkahnya, lebar yang sama ditandai untuk dibaca dari huruf sekitarnya', () => {
  const small = drawnGlyph('l')
  assert.deepEqual({ ...matchShape(small.outline, reference, [small.advance]), score: 0 }, { char: 'l', score: 0, stem: false, advance: small.advance })
  const capital = drawnGlyph('I')
  assert.equal(matchShape(capital.outline, reference, [capital.advance]).stem, true)
  assert.equal(matchShape(small.outline, reference).stem, true)
})

test('titik tengah yang lebarnya beda dari acuan tetap dikenali dari bentuknya', () => {
  const outline = charProcOutline('1 0 -10 -10 10 10 d1\n.11621 .31103 .1001 .1001 re\nf')
  assert.ok(outline)
  assert.equal(matchShape(outline, reference, [0.333]).char, '·')
})

test('glyph kosong adalah spasi, glyph berisi gambar raster tidak bisa dibaca bentuknya', () => {
  assert.deepEqual(charProcOutline('0.278 0 d0'), [])
  assert.equal(matchShape([], reference).char, ' ')
  assert.equal(charProcOutline('1 0 0 0 1 1 d1\nq 1 0 0 1 0 0 cm\nBI /W 4 /H 4 /BPC 1 /IM true ID xxxx EI\nQ'), null)
})

test('garis tepi tanpa isi diabaikan, hanya bentuk yang diisi yang dibaca', () => {
  const outline = charProcOutline('1 0 0 0 1 1 d1\n0 0 m 1 1 l S\n0.1 0.1 0.2 0.5 re f')
  assert.deepEqual(outline?.length, 1)
})
