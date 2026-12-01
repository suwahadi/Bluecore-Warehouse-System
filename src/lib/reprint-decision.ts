import type { ReprintView } from '@/domain/po/reprint'
import { apiSend } from '@/lib/api-client'

export const decideRequest = async (item: ReprintView, approve: boolean, note: string) => apiSend(`/api/v1/reprint-requests/${item.id}/decision`, 'POST', { version: item.version, approve, note })
