import { sessionList } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { userSessions } from '@/server/services/user-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'session.manage' },
  doc: { tag: 'Sesi', summary: 'Sesi aktif milik akun', success: { status: 200, schema: sessionList } },
  handler: async ({ ctx, params }) => json({ items: await userSessions(ctx, pathId(params)) }),
})
