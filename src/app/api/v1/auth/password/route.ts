import { passwordChangedResponse } from '@/server/api-responses'
import { changePasswordBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { changeOwnPassword } from '@/server/services/auth-service'

export const PUT = defineRoute({
  access: { kind: 'session', duringPasswordChange: true },
  doc: {
    tag: 'Autentikasi',
    summary: 'Mengganti password sendiri',
    description:
      'Wajib menyertakan password saat ini. Password baru minimal 8 karakter, maksimal 128, tidak sama dengan username, dan berbeda dari password saat ini. Sesi lain milik akun ini dicabut, sesi ini tetap berlaku.',
    success: { status: 200, schema: passwordChangedResponse },
    errors: ['PASSWORD_INVALID', 'RATE_LIMITED'],
  },
  body: changePasswordBody,
  handler: async ({ ctx, body, meta }) => json({ mustChangePassword: false, otherSessionsRevoked: await changeOwnPassword(ctx, body, meta) }),
})
