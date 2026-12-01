import { packingOpened } from '@/server/api-responses'
import { retargetBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { retargetCarton } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Memindahkan isi kardus terbuka ke kardus fisik lain dari PO yang sama',
    description: 'Dipakai saat menutup bila BARCODE KARDUS yang discan milik kardus Siap packing lain dari PO yang sama. Kardus lama kembali Siap packing tanpa catatan kurang; kardus fisik terkunci untuk akun ini dengan openId baru.',
    success: { status: 200, schema: packingOpened },
    errors: ['FORBIDDEN'],
  },
  body: retargetBody,
  handler: async ({ ctx, params, body, meta }) => json(await retargetCarton(ctx, pathId(params), body, meta)),
})
