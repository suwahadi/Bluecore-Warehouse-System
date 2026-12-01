import { versionList } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { sourceParam } from '@/server/route-params'
import { listVersions } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: { tag: 'Sumber data', summary: 'Daftar versi satu sumber data', success: { status: 200, schema: versionList } },
  handler: async ({ params }) => json({ items: await listVersions(sourceParam(params)) }),
})
