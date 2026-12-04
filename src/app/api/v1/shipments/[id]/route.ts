import { shipmentDetailEnvelope } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { shipmentDetail } from '@/server/services/shipment-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'shipping.read' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Detail surat jalan dengan kardus per PO',
    description: 'Kardus dikelompokkan per PO dari salinan beku pekerjaan. Surat jalan produsen lain dijawab tidak ditemukan.',
    success: { status: 200, schema: shipmentDetailEnvelope },
  },
  handler: async ({ ctx, params }) => json({ shipment: await shipmentDetail(ctx, pathId(params)) }),
})
