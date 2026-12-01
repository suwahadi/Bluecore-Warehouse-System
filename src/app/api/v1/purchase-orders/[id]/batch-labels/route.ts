import { batchLabelsResult } from '@/server/api-responses'
import { batchLabelsBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { printBatchLabels } from '@/server/services/production-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'production.manage' },
  doc: {
    tag: 'PO',
    summary: 'Mencatat cetak label batch (stiker BN/ED) dan mengembalikan isinya',
    description: 'Satu stiker per pcs dengan BN dan ED PO ini. Cetak pertama membuat PO Sedang diproduksi dan membuka cetak label kardus. Cetak berikutnya perlu pengajuan cetak ulang yang disetujui Superadmin.',
    success: { status: 201, schema: batchLabelsResult },
    errors: ['NOT_FOUND'],
  },
  body: batchLabelsBody,
  handler: async ({ ctx, params, body, meta }) => {
    const { bn, ed, count, message, detail } = await printBatchLabels(ctx, pathId(params), body, meta)
    return json({ bn, ed, count, message, purchaseOrder: detail }, 201)
  },
})
