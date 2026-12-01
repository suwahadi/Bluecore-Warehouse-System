import { clearedSessionCookie, defineRoute, json } from '@/server/http'
import { logout } from '@/server/services/auth-service'

export const POST = defineRoute({
  access: { kind: 'session', duringPasswordChange: true },
  doc: { tag: 'Autentikasi', summary: 'Keluar dan mencabut sesi ini', success: { status: 204 } },
  handler: async ({ ctx, meta }) => {
    await logout(ctx, meta)
    return json(null, 204, { 'set-cookie': clearedSessionCookie() })
  },
})
