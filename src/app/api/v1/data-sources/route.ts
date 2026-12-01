import { dataSourceList } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { listSources } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: { tag: 'Sumber data', summary: 'Empat sumber data tabel beserta versi yang dipakai', success: { status: 200, schema: dataSourceList } },
  handler: async () => json({ items: await listSources() }),
})
