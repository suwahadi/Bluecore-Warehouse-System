import { userEnvelope } from '@/server/api-responses'
import { changeRoleBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { changeUserRole } from '@/server/services/user-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'user.manage' },
  doc: {
    tag: 'Pengguna',
    summary: 'Mengubah peran atau produsen akun',
    description:
      'Superadmin memindahkan akun antara Superadmin dan Admin, atau memindahkan Admin ke produsen lain. Semua sesi akun itu dicabut. Stasiun bawaan dikosongkan bila akun bukan lagi Staf di produsen yang sama.',
    success: { status: 200, schema: userEnvelope },
    errors: ['SELF_CHANGE_FORBIDDEN', 'OUT_OF_SCOPE', 'VERSION_CONFLICT', 'LAST_SUPERADMIN', 'LAST_PRODUCER_ADMIN'],
    stepUp: 'target-superadmin',
  },
  body: changeRoleBody,
  handler: async ({ ctx, body, params, meta }) => json({ user: await changeUserRole(ctx, pathId(params), body, meta) }),
})
