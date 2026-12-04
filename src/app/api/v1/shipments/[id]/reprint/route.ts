import { shipmentReprinted } from '@/server/api-responses'
import { shipmentReprintBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { reprintShipment } from '@/server/services/shipment-actions-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'shipping.manage' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Mencetak ulang surat jalan dengan pengajuan yang disetujui',
    description: 'Mengembalikan lembar yang dibekukan saat cetak pertama. Satu persetujuan untuk satu kali cetak ulang.',
    success: { status: 200, schema: shipmentReprinted },
  },
  body: shipmentReprintBody,
  handler: async ({ ctx, params, body, meta }) => json(await reprintShipment(ctx, pathId(params), body, meta)),
})
