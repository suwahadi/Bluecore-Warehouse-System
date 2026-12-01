import { sourceHistoryList } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { sourceHistory } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: { tag: 'Sumber data', summary: 'Riwayat versi semua sumber data, terbaru lebih dulu', success: { status: 200, schema: sourceHistoryList } },
  handler: async () => json({ items: await sourceHistory() }),
})
