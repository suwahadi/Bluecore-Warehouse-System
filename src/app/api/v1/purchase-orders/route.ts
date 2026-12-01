import { poItemEnvelope, poList } from '@/server/api-responses'
import { poCreateBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { createPurchaseOrder, listPurchaseOrders } from '@/server/services/po-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'purchase.read' },
  doc: {
    tag: 'PO',
    summary: 'Daftar PO dalam cakupan akun',
    description: 'Superadmin melihat semua produsen beserta ID barcode PO. Admin hanya melihat PO produsennya.',
    success: { status: 200, schema: poList },
  },
  handler: async ({ ctx }) => json({ items: await listPurchaseOrders(ctx) }),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'purchase.manage' },
  doc: {
    tag: 'PO',
    summary: 'Membuat PO baru sebagai versi baru Master PO',
    description: 'Wajib konfirmasi password Superadmin. ID barcode PO kosong berarti memakai ID bawaan.',
    success: { status: 201, schema: poItemEnvelope },
    stepUp: 'always',
  },
  body: poCreateBody,
  handler: async ({ ctx, body, meta }) => {
    const { note, ...input } = body
    return json({ purchaseOrder: await createPurchaseOrder(ctx, input, note ?? null, meta) }, 201)
  },
})
