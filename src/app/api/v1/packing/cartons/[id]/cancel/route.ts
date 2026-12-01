import { cancelPackingBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { cancelPacking } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Membatalkan kardus yang sedang dipacking, dengan laporan barang kurang bila ada',
    description: 'Hanya akun yang membuka kardus. Kardus kembali ke antrean dan kuncinya lepas.',
    success: { status: 204 },
    errors: ['FORBIDDEN'],
  },
  body: cancelPackingBody,
  handler: async ({ ctx, params, body, meta }) => {
    await cancelPacking(ctx, pathId(params), body.openId, { scanned: body.scanned, lack: body.lack }, meta)
    return json(null, 204)
  },
})
