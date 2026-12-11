import { READ_FAILED, type PdfRender } from './read-files'

const RENDER_SIDE = 2400

const MAX_RENDER_PAGES = 4

const asset = (path: string): string => new URL(`/ocr/pdf/${path}`, window.location.origin).href

const pngOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(READ_FAILED))), 'image/png'))

export const renderPdfPages: PdfRender = async pdf => {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  GlobalWorkerOptions.workerSrc = asset('pdf.worker.min.mjs')
  const task = getDocument({
    data: pdf.slice(),
    disableFontFace: true,
    standardFontDataUrl: asset('standard_fonts/'),
    wasmUrl: asset('wasm/'),
  })
  try {
    const file = await task.promise
    const images: Blob[] = []
    for (let number = 1; number <= Math.min(file.numPages, MAX_RENDER_PAGES); number += 1) {
      const page = await file.getPage(number)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: RENDER_SIDE / Math.max(size.width, size.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport, background: '#ffffff' }).promise
      images.push(await pngOf(canvas))
      page.cleanup()
    }
    return images
  } finally {
    await task.destroy()
  }
}
