import { versionRowsEnvelope } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { sourceParam, versionParam } from '@/server/route-params'
import { versionRows } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: { tag: 'Sumber data', summary: 'Isi satu versi sumber data dalam bentuk baris', success: { status: 200, schema: versionRowsEnvelope } },
  handler: async ({ params }) => json({ rows: await versionRows(sourceParam(params), versionParam(params)) }),
})
