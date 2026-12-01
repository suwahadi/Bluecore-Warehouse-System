import { packingMessage } from '@/server/api-responses'
import { holdBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { reportHold } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Melaporkan barang Hold untuk BN kardus yang sedang dipacking',
    description: 'Hanya akun yang membuka kardus. Hold dicatat dan tampil ke Admin; isi kardus tetap harus penuh.',
    success: { status: 201, schema: packingMessage },
    errors: ['FORBIDDEN'],
  },
  body: holdBody,
  handler: async ({ ctx, params, body, meta }) => json(await reportHold(ctx, pathId(params), body.openId, { qty: body.qty, reason: body.reason }, meta), 201),
})
