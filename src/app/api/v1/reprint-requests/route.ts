import { reprintList } from '@/server/api-responses'
import { reprintListQuery } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pendingReprints } from '@/server/services/reprint-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'reprint.decide' },
  doc: {
    tag: 'PO',
    summary: 'Daftar pengajuan cetak ulang dari Admin semua produsen',
    description: 'Yang menunggu tampil lebih dulu, lalu yang terbaru. Paling banyak 200 pengajuan.',
    success: { status: 200, schema: reprintList },
  },
  query: reprintListQuery,
  handler: async ({ ctx, query }) => json({ items: await pendingReprints(ctx, query.status) }),
})
