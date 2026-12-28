import { storedPoEnvelope } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { storedPurchaseOrder } from '@/server/services/stored-po-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'purchase.read' },
  doc: {
    tag: 'PO',
    summary: 'Detail PO Tersimpan',
    description: 'PO yang semua kardusnya sudah Terkirim memakai id PO. Terbitan yang di-reject memakai id penutupannya, dan memuat alasan serta data sebelum di-reject. Admin hanya melihat PO produsennya.',
    success: { status: 200, schema: storedPoEnvelope },
    errors: ['NOT_FOUND'],
  },
  handler: async ({ ctx, params }) => json({ storedPurchaseOrder: await storedPurchaseOrder(ctx, pathId(params)) }),
})
