import { glyphReference, type GlyphReference } from './glyph-shapes'
import type { GlyphLoad } from './read-files'
import { readerAsset } from './reader-assets'

const REFERENCE_FONTS = ['LiberationSans-Regular.ttf', 'LiberationSans-Bold.ttf']

let loading: Promise<GlyphReference> | null = null

export const loadGlyphReference: GlyphLoad = () => {
  loading ??= Promise.all(REFERENCE_FONTS.map(name => readerAsset(`pdf/standard_fonts/${name}`)))
    .then(glyphReference)
    .catch((error: unknown) => {
      loading = null
      throw error
    })
  return loading
}
