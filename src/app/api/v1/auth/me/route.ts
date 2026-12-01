import { meResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { describeSession } from '@/server/session-view'

export const GET = defineRoute({
  access: { kind: 'session', duringPasswordChange: true },
  doc: { tag: 'Autentikasi', summary: 'Akun yang sedang masuk, izinnya, dan status password', success: { status: 200, schema: meResponse } },
  handler: async ({ ctx }) => json(describeSession(ctx)),
})
