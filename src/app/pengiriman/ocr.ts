import { OCR_FAILED, READ_FAILED, type OcrRun } from './read-files'

const MAX_SIDE = 3000

const asset = (path: string): string => new URL(`/ocr/${path}`, window.location.origin).href

const recognize: OcrRun = async (images, onProgress) => {
  const { createWorker, OEM, PSM } = await import('tesseract.js')
  onProgress(2)
  let done = 0
  let stop: (reason: unknown) => void = () => undefined
  const broken = new Promise<never>((_, reject) => {
    stop = reject
  })
  const loading = createWorker(['ind', 'eng'], OEM.LSTM_ONLY, {
    workerPath: asset('worker.min.js'),
    corePath: asset('core'),
    langPath: asset('lang'),
    workerBlobURL: false,
    gzip: true,
    errorHandler: stop,
    logger: message => {
      if (message.status === 'recognizing text') onProgress(Math.round(10 + 88 * ((done + message.progress) / images.length)))
    },
  })
  const worker = await Promise.race([loading, broken])
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN })
    onProgress(10)
    const texts: string[] = []
    for (const image of images) {
      const result = await worker.recognize(image)
      texts.push(result.data.text)
      done += 1
    }
    onProgress(100)
    return texts
  } finally {
    await worker.terminate()
  }
}

const uprightImage = async (image: Blob): Promise<Blob> => {
  const bitmap = await createImageBitmap(image, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error(READ_FAILED)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.convertToBlob({ type: 'image/png' })
}

export const ocrImages: OcrRun = async (images, onProgress) => {
  if (images.length === 0) return []
  const upright = await Promise.all(images.map(uprightImage))
  try {
    return await recognize(upright, onProgress)
  } catch {
    throw new Error(OCR_FAILED)
  }
}
