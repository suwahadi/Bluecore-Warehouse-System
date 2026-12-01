import { stepUpResponse } from '@/server/api-responses'
import { stepUpBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { confirmPassword } from '@/server/services/auth-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Autentikasi',
    summary: 'Konfirmasi password Superadmin atau Admin untuk aksi sensitif',
    description: 'Untuk Superadmin dan Admin, bukan Staf. Password yang benar membuka aksi sensitif selama STEP_UP_MINUTES pada sesi ini. Salah berulang kali ikut dihitung dalam batas percobaan login akun itu.',
    success: { status: 200, schema: stepUpResponse },
    errors: ['FORBIDDEN', 'PASSWORD_INVALID', 'RATE_LIMITED'],
  },
  body: stepUpBody,
  handler: async ({ ctx, body, meta }) => json({ stepUpUntil: (await confirmPassword(ctx, body.password, meta)).toISOString() }),
})
