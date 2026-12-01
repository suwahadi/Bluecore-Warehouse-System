import { userEnvelope } from '@/server/api-responses'
import { resetPasswordBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { resetUserPassword } from '@/server/services/user-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'user.manage' },
  doc: {
    tag: 'Pengguna',
    summary: 'Mengatur password sementara untuk akun lain',
    description:
      'Untuk akun yang lupa password. Semua sesi akun itu dicabut, batas percobaan login akun itu dibuka kembali, dan pemiliknya wajib mengganti password saat login berikutnya. Password sendiri diganti lewat PUT /api/v1/auth/password.',
    success: { status: 200, schema: userEnvelope },
    errors: ['SELF_CHANGE_FORBIDDEN', 'OUT_OF_SCOPE'],
    stepUp: 'target-superadmin',
  },
  body: resetPasswordBody,
  handler: async ({ ctx, body, params, meta }) => json({ user: await resetUserPassword(ctx, pathId(params), body, meta) }),
})
