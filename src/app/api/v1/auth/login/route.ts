import { loginResponse } from '@/server/api-responses'
import { loginBody } from '@/server/api-schemas'
import { db } from '@/server/db/client'
import { defineRoute, json, sessionCookie } from '@/server/http'
import { loginWithPassword } from '@/server/services/auth-service'
import { revokeSession } from '@/server/sessions'

export const POST = defineRoute({
  access: { kind: 'public' },
  doc: {
    tag: 'Autentikasi',
    summary: 'Masuk dengan username dan password',
    description:
      'Username tidak membedakan huruf besar dan kecil. Berhasil: cookie sesi bc_session dipasang dan sesi lama di browser yang sama dicabut. Bila mustChangePassword bernilai true, semua endpoint selain me, logout, dan password menolak dengan PASSWORD_CHANGE_REQUIRED sampai password diganti.',
    success: { status: 200, schema: loginResponse },
    errors: ['INVALID_CREDENTIALS', 'ACCOUNT_INACTIVE', 'PRODUCER_INACTIVE', 'RATE_LIMITED'],
  },
  body: loginBody,
  handler: async ({ body, ctx, meta }) => {
    const result = await loginWithPassword(body, meta)
    if (ctx) await revokeSession(db(), ctx.sessionId, 'replaced_by_login', new Date())
    return json(
      {
        user: result.user,
        permissions: result.permissions,
        mustChangePassword: result.mustChangePassword,
        session: { idleExpiresAt: result.session.idleExpiresAt.toISOString(), absoluteExpiresAt: result.session.absoluteExpiresAt.toISOString() },
      },
      200,
      { 'set-cookie': sessionCookie(result.session.token, result.session.absoluteExpiresAt) },
    )
  },
})
