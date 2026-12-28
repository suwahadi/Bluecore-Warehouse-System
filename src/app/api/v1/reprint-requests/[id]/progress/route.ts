import { poDetailEnvelope } from '@/server/api-responses'
import { reprintProgressBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { confirmReprint } from '@/server/services/reprint-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'production.manage' },
  doc: {
    tag: 'PO',
    summary: 'Mencatat cetak ulang tercetak sampai kardus berapa',
    description: 'Diisi setelah dialog cetak ditutup. Nomor kardus terakhir yang tercetak, atau null bila belum ada yang tercetak. Kardus yang belum tercetak bisa dicetak lagi tanpa pengajuan baru.',
    success: { status: 200, schema: poDetailEnvelope },
    errors: ['NOT_FOUND', 'VERSION_CONFLICT'],
  },
  body: reprintProgressBody,
  handler: async ({ ctx, params, body, meta }) => json({ purchaseOrder: await confirmReprint(ctx, pathId(params), body, meta) }),
})
