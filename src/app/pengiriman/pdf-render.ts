import { READ_FAILED, READER_FAILED, type PdfRender } from './read-files'
import { readerAsset, withRetry } from './reader-assets'

const RENDER_SIDE = 2400

const MAX_RENDER_PAGES = 4

const WORKER = 'pdf.worker.min.mjs'

const asset = (path: string): string => new URL(`/ocr/pdf/${path}`, window.location.origin).href

const loadPdfReader = async () => {
  try {
    const [{ getDocument, GlobalWorkerOptions, PDFWorker }] = await Promise.all([withRetry(() => import('pdfjs-dist')), readerAsset(`pdf/${WORKER}`)])
    GlobalWorkerOptions.workerSrc = asset(WORKER)
    const worker = new PDFWorker()
    await worker.promise
    return { getDocument, worker }
  } catch {
    throw new Error(READER_FAILED)
  }
}

const pngOf = (canvas: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error(READ_FAILED))), 'image/png'))

export const renderPdfPages: PdfRender = async pdf => {
  const { getDocument, worker } = await loadPdfReader()
  const task = getDocument({
    data: pdf.slice(),
    worker,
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
    worker.destroy()
  }
}
