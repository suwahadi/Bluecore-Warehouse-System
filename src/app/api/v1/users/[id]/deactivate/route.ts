import { userEnvelope } from '@/server/api-responses'
import { statusChangeBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { deactivateUser } from '@/server/services/user-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'user.manage' },
  doc: {
    tag: 'Pengguna',
    summary: 'Menonaktifkan akun',
    description: 'Berlaku untuk akun Aktif dan Undangan. Semua sesi akun itu dicabut. Akun tidak pernah dihapus permanen.',
    success: { status: 200, schema: userEnvelope },
    errors: ['SELF_CHANGE_FORBIDDEN', 'OUT_OF_SCOPE', 'VERSION_CONFLICT', 'LAST_SUPERADMIN', 'LAST_PRODUCER_ADMIN'],
    stepUp: 'target-superadmin',
  },
  body: statusChangeBody,
  handler: async ({ ctx, body, params, meta }) => json({ user: await deactivateUser(ctx, pathId(params), body, meta) }),
})
