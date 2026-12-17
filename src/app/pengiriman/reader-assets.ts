const RETRY_DELAYS: readonly number[] = [500, 1500]

const pause = (milliseconds: number): Promise<void> => new Promise(resolve => setTimeout(resolve, milliseconds))

export const withRetry = async <T>(task: () => Promise<T>, delays: readonly number[] = RETRY_DELAYS): Promise<T> => {
  for (const delay of delays) {
    try {
      return await task()
    } catch {
      await pause(delay)
    }
  }
  return task()
}

export const readerAsset = (path: string): Promise<Uint8Array> =>
  withRetry(async () => {
    const response = await fetch(`/ocr/${path}`)
    if (!response.ok) throw new Error(`${path}: ${response.status}`)
    return new Uint8Array(await response.arrayBuffer())
  })
