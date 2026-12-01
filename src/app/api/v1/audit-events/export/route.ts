import { auditExportQuery } from '@/server/api-schemas'
import { defineRoute } from '@/server/http'
import { exportAuditCsv } from '@/server/services/audit-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'audit.read' },
  doc: {
    tag: 'Audit',
    summary: 'Ekspor log audit ke CSV',
    description: 'Maksimal 10.000 baris, UTF-8 dengan BOM, baris CRLF. Sel yang diawali =, +, -, @, tab, atau carriage return diberi awalan tanda kutip tunggal.',
    success: { status: 200, contentType: 'text/csv' },
  },
  query: auditExportQuery,
  handler: async ({ query }) =>
    new Response(await exportAuditCsv(query), {
      status: 200,
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="audit-bluecore-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    }),
})
