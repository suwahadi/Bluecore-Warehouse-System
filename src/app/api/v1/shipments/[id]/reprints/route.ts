import { reprintEnvelope } from '@/server/api-responses'
import { shipmentReprintRequestBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { requestShipmentReprint } from '@/server/services/shipment-actions-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'shipping.manage' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Mengajukan cetak ulang surat jalan',
    description: 'Satu pengajuan terbuka per surat jalan. Superadmin memutuskan lewat POST /api/v1/reprint-requests/{id}/decision.',
    success: { status: 201, schema: reprintEnvelope },
  },
  body: shipmentReprintRequestBody,
  handler: async ({ ctx, params, body, meta }) => json({ request: await requestShipmentReprint(ctx, pathId(params), body, meta) }, 201),
})
