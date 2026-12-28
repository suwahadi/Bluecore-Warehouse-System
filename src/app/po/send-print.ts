import { errorMessageOf, type ApiResult } from '@/lib/api-client'
import type { StickerData } from '@/server/services/production-service'
import type { PoDetail } from '@/server/services/po-service'

type Api = { send: (path: string, method: 'POST', body: unknown) => Promise<ApiResult>; get: (path: string) => Promise<ApiResult> }

export type PrintRequest = { from: number; to: number } | { requestId: string }

export type PrintOutcome = { kind: 'printed'; detail: PoDetail; stickers: StickerData[]; message: string } | { kind: 'failed'; message: string; detail: PoDetail | null } | { kind: 'session-lost' }

export const sendPrint = async (api: Api, id: string, body: PrintRequest & { issue: number }): Promise<PrintOutcome> => {
  const path = `/api/v1/purchase-orders/${id}`
  const sent = await api.send(`${path}/prints`, 'POST', body)
  if (sent.status === 401) return { kind: 'session-lost' }
  if (sent.ok) return { kind: 'printed', detail: sent.data.purchaseOrder, stickers: sent.data.stickers, message: sent.data.message }
  const fresh = await api.get(path)
  if (fresh.status === 401) return { kind: 'session-lost' }
  return { kind: 'failed', message: errorMessageOf(sent), detail: fresh.ok ? fresh.data.purchaseOrder : null }
}
