import { openIdBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { touchCarton } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Tanda hidup layar packing, memperpanjang kunci kardus',
    description: 'Hanya akun yang membuka kardus dengan openId yang sama. Kunci habis 20 menit setelah tanda hidup terakhir.',
    success: { status: 204 },
    errors: ['FORBIDDEN'],
  },
  body: openIdBody,
  handler: async ({ ctx, params, body }) => {
    await touchCarton(ctx, pathId(params), body.openId)
    return json(null, 204)
  },
})
