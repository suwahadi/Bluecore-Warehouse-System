import { shipmentCancelled } from '@/server/api-responses'
import { shipmentCancelBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { cancelShipment } from '@/server/services/shipment-actions-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'shipping.manage' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Membatalkan surat jalan atau validasinya',
    description:
      'Surat jalan Siap jalan menjadi Dibatalkan: kardusnya kembali Selesai packing dan pengajuan cetak ulang yang terbuka ikut batal. Surat jalan Terkirim kembali Siap jalan: kardus yang diterima kembali Siap jalan dan file bukti tetap tersimpan. Wajib alasan dan konfirmasi password akun ini.',
    stepUp: 'always',
    success: { status: 200, schema: shipmentCancelled },
    errors: ['VERSION_CONFLICT'],
  },
  body: shipmentCancelBody,
  handler: async ({ ctx, params, body, meta }) => json(await cancelShipment(ctx, pathId(params), body, meta)),
})
