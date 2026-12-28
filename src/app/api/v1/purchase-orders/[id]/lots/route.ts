import { poDetailEnvelope } from '@/server/api-responses'
import { lotsBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { saveLots } from '@/server/services/production-service'

export const PUT = defineRoute({
  access: { kind: 'permission', permission: 'production.manage' },
  doc: {
    tag: 'PO',
    summary: 'Menyimpan tanggal produksi per batch, sehingga BN dan ED terbentuk',
    description: 'Hanya Admin produsen pemilik PO. Ditolak bila PO belum punya ID barcode PO atau datanya belum lengkap. issue adalah terbitan yang dilihat pengguna; bila PO sudah di-reject sesudahnya, permintaan ditolak.',
    success: { status: 200, schema: poDetailEnvelope },
    errors: ['NOT_FOUND'],
  },
  body: lotsBody,
  handler: async ({ ctx, params, body, meta }) => json({ purchaseOrder: await saveLots(ctx, pathId(params), body.lots, meta, new Date(), body.issue) }),
})
