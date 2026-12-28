export const NETWORK_ERROR = 'Server belum bisa dihubungi. Periksa jaringan, lalu coba lagi.'

export type ApiResult = { ok: boolean; status: number; data: any }

export const apiSend = async (path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown): Promise<ApiResult> => {
  try {
    const response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

export const apiSendForm = async (path: string, form: FormData): Promise<ApiResult> => {
  try {
    const response = await fetch(path, { method: 'POST', body: form })
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

export const apiGet = async (path: string, signal?: AbortSignal): Promise<ApiResult> => {
  try {
    const response = await fetch(path, { signal })
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

export const apiUpload = async (path: string, file: File): Promise<ApiResult> => {
  try {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) }, body: file })
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

export type DownloadResult = { ok: true; status: number; data: null; file: { name: string; blob: Blob } } | { ok: false; status: number; data: any }

const fileNameOf = (disposition: string | null): string => /filename="([^"]+)"/.exec(disposition ?? '')?.[1] ?? 'unduhan'

export const apiDownload = async (path: string, body: unknown): Promise<DownloadResult> => {
  try {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (!response.ok) return { ok: false, status: response.status, data: await response.json().catch(() => null) }
    return { ok: true, status: response.status, data: null, file: { name: fileNameOf(response.headers.get('content-disposition')), blob: await response.blob() } }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

export const apiPutFile = async (path: string, body: Blob): Promise<ApiResult> => {
  try {
    const response = await fetch(path, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body })
    return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

export const errorMessageOf = (result: ApiResult): string => {
  const fields: Record<string, string> | undefined = result.data?.error?.fields
  return (fields && Object.values(fields)[0]) ?? result.data?.error?.message ?? NETWORK_ERROR
}

export const retryable = (status: number): boolean => status === 0 || status >= 500
