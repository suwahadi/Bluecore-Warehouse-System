import { poItemEnvelope } from '@/server/api-responses'
import { poRejectBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { rejectPurchaseOrder } from '@/server/services/po-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'purchase.manage' },
  doc: {
    tag: 'PO',
    summary: 'Me-reject PO dan memulainya lagi dengan nomor yang sama',
    description:
      'Wajib alasan dan konfirmasi password Superadmin. Terbitan lama ditutup: kardusnya ditarik kecuali yang sudah terkirim, pengajuan cetak ulangnya dibatalkan, dan stikernya tidak berlaku lagi. product berisi null bila produk dan qty tidak berubah. Ditolak bila ada kardus yang sedang dipacking, atau bila issue tidak sama dengan terbitan yang aktif.',
    success: { status: 201, schema: poItemEnvelope },
    errors: ['NOT_FOUND'],
    stepUp: 'always',
  },
  body: poRejectBody,
  handler: async ({ ctx, params, body, meta }) => json({ purchaseOrder: await rejectPurchaseOrder(ctx, pathId(params), body, meta) }, 201),
})
