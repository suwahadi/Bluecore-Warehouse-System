import { poDetailEnvelope } from '@/server/api-responses'
import { unpackBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { unpackCarton } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'production.manage' },
  doc: {
    tag: 'Packing',
    summary: 'Membatalkan packing kardus yang sudah selesai',
    description: 'Admin produsen mengembalikan kardus Selesai packing menjadi Siap packing dengan alasan. packedAt adalah waktu packing yang tampil di layar; bila kardus sudah dipacking ulang, pembatalan ditolak. Rekaman sebelumnya ditandai Dibatalkan.',
    success: { status: 200, schema: poDetailEnvelope },
    errors: ['NOT_FOUND'],
    stepUp: 'always',
  },
  body: unpackBody,
  handler: async ({ ctx, params, body, meta }) => json({ purchaseOrder: await unpackCarton(ctx, pathId(params), body, meta) }),
})
