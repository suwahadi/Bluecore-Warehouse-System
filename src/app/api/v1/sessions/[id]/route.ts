import { reasonBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { revokeSessionById } from '@/server/services/user-service'

export const DELETE = defineRoute({
  access: { kind: 'permission', permission: 'session.manage' },
  doc: { tag: 'Sesi', summary: 'Mencabut sesi akun dalam cakupan kelola', success: { status: 204 }, errors: ['OUT_OF_SCOPE'] },
  body: reasonBody,
  handler: async ({ ctx, body, params, meta }) => {
    await revokeSessionById(ctx, pathId(params), body, meta)
    return json(null, 204)
  },
})
