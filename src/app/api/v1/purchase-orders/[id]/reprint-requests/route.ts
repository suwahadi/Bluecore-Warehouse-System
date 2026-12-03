import { poDetailEnvelope } from '@/server/api-responses'
import { reprintRequestBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { requestReprint } from '@/server/services/reprint-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'production.manage' },
  doc: {
    tag: 'PO',
    summary: 'Mengajukan cetak ulang label kardus atau label batch ke Superadmin',
    description: 'Admin produsen mengajukan dengan alasan. Label kardus hanya bisa diajukan selama kardus Siap packing atau Dipacking. Satu persetujuan Superadmin berlaku untuk satu kali cetak ulang.',
    success: { status: 201, schema: poDetailEnvelope },
    errors: ['NOT_FOUND'],
  },
  body: reprintRequestBody,
  handler: async ({ ctx, params, body, meta }) => json({ purchaseOrder: await requestReprint(ctx, pathId(params), body, meta) }, 201),
})
