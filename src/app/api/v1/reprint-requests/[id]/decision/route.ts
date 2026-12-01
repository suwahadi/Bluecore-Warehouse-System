import { reprintEnvelope } from '@/server/api-responses'
import { reprintDecisionBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { decideReprint } from '@/server/services/reprint-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'reprint.decide' },
  doc: {
    tag: 'PO',
    summary: 'Menyetujui atau menolak pengajuan cetak ulang',
    description: 'Penolakan wajib alasan minimal 3 karakter. Pengajuan yang sudah diputuskan tidak bisa diubah.',
    success: { status: 200, schema: reprintEnvelope },
    errors: ['NOT_FOUND', 'VERSION_CONFLICT'],
  },
  body: reprintDecisionBody,
  handler: async ({ ctx, params, body, meta }) => json({ request: await decideReprint(ctx, pathId(params), body, meta) }),
})
