import { userEnvelope } from '@/server/api-responses'
import { statusChangeBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { activateUser } from '@/server/services/user-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'user.manage' },
  doc: {
    tag: 'Pengguna',
    summary: 'Mengaktifkan akun Undangan atau Nonaktif',
    success: { status: 200, schema: userEnvelope },
    errors: ['OUT_OF_SCOPE', 'VERSION_CONFLICT'],
    stepUp: 'target-superadmin',
  },
  body: statusChangeBody,
  handler: async ({ ctx, body, params, meta }) => json({ user: await activateUser(ctx, pathId(params), body, meta) }),
})
