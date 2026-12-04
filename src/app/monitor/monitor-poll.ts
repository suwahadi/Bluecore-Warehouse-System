import { apiGet, type ApiResult } from '@/lib/api-client'
import type { MonitorSnapshot } from '@/server/services/overview-service'

export type PollOutcome = 'ok' | 'session' | 'error'

export const MONITOR_REFRESH_MS = 30_000

export const MONITOR_TIMEOUT_MS = 20_000

const isSnapshot = (data: unknown): data is MonitorSnapshot =>
  typeof data === 'object' &&
  data !== null &&
  'producer' in data &&
  typeof data.producer === 'string' &&
  'at' in data &&
  typeof data.at === 'string' &&
  'stats' in data &&
  typeof data.stats === 'object' &&
  data.stats !== null

export const fetchMonitor = (): Promise<ApiResult> => apiGet('/api/v1/monitor', AbortSignal.timeout(MONITOR_TIMEOUT_MS))

export const pollOutcome = (result: ApiResult): PollOutcome => {
  if (result.ok) return isSnapshot(result.data) ? 'ok' : 'error'
  return result.status === 401 ? 'session' : 'error'
}

export const updatedAtLabel = (iso: string): string => new Date(iso).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false })
