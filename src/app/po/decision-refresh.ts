import type { ReprintStatus } from '@/domain/po/reprint'
import type { Role } from '@/domain/roles'

const REFRESH_MS = 30_000

type Page = { readonly visibilityState: DocumentVisibilityState; addEventListener: (type: 'visibilitychange', listener: () => void) => void; removeEventListener: (type: 'visibilitychange', listener: () => void) => void }

export const awaitsDecision = (role: Role, items: ReadonlyArray<{ status: ReprintStatus }>): boolean => role !== 'superadmin' && items.some(item => item.status === 'menunggu')

export const watchDecision = (onRefresh: () => void, page: Page = document): (() => void) => {
  const refresh = (): void => {
    if (page.visibilityState === 'visible') onRefresh()
  }
  const timer = setInterval(refresh, REFRESH_MS)
  page.addEventListener('visibilitychange', refresh)
  return () => {
    clearInterval(timer)
    page.removeEventListener('visibilitychange', refresh)
  }
}
