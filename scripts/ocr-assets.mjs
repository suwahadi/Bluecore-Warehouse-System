import { copyFileSync, cpSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const modules = join(root, 'node_modules')
const target = join(root, 'public', 'ocr')

const assets = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz', 'lang/ind.traineddata.gz'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf/pdf.worker.min.mjs'],
  ['pdfjs-dist/wasm/openjpeg.wasm', 'pdf/wasm/openjpeg.wasm'],
  ['pdfjs-dist/wasm/openjpeg_nowasm_fallback.js', 'pdf/wasm/openjpeg_nowasm_fallback.js'],
  ['pdfjs-dist/wasm/jbig2.wasm', 'pdf/wasm/jbig2.wasm'],
  ['pdfjs-dist/wasm/jbig2_nowasm_fallback.js', 'pdf/wasm/jbig2_nowasm_fallback.js'],
  ['pdfjs-dist/wasm/qcms_bg.wasm', 'pdf/wasm/qcms_bg.wasm'],
]

for (const [from, to] of assets) {
  const destination = join(target, to)
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(join(modules, from), destination)
}

cpSync(join(modules, 'pdfjs-dist/standard_fonts'), join(target, 'pdf/standard_fonts'), { recursive: true })
