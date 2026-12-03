import { printResult } from '@/server/api-responses'
import { printBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { printLabels } from '@/server/services/production-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'production.manage' },
  doc: {
    tag: 'PO',
    summary: 'Mencatat cetak label kardus dan mengembalikan data stiker',
    description: 'Isinya rentang kardus untuk cetak pertama, atau satu kardus dengan pengajuan cetak ulang yang disetujui. Cetak ulang tetap bisa setelah kardus dipacking atau terkirim. Setiap kardus dicetak sebagai sepasang stiker FULFILLMENT dan PRODUKSI.',
    success: { status: 201, schema: printResult },
    errors: ['NOT_FOUND'],
  },
  body: printBody,
  handler: async ({ ctx, params, body, meta }) => {
    const { runId, message, stickers, detail } = await printLabels(ctx, pathId(params), body, meta)
    return json({ runId, message, stickers, purchaseOrder: detail }, 201)
  },
})
