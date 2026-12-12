import { glyphReference, type GlyphReference } from './glyph-shapes'
import type { GlyphLoad } from './read-files'

const REFERENCE_FONTS = ['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf']

let loading: Promise<GlyphReference> | null = null

const fontBytes = async (name: string): Promise<Uint8Array> => {
  const response = await fetch(`/ocr/pdf/standard_fonts/${name}`)
  if (!response.ok) throw new Error(`${name}: ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

export const loadGlyphReference: GlyphLoad = () => {
  loading ??= Promise.all(REFERENCE_FONTS.map(fontBytes))
    .then(glyphReference)
    .catch((error: unknown) => {
      loading = null
      throw error
    })
  return loading
}
