import { auditList } from '@/server/api-responses'
import { auditQuery } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { listAuditEvents } from '@/server/services/audit-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'audit.read' },
  doc: { tag: 'Audit', summary: 'Log audit, terbaru lebih dulu', success: { status: 200, schema: auditList } },
  query: auditQuery,
  handler: async ({ query }) => json(await listAuditEvents(query)),
})
