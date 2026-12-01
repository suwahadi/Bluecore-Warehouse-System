import { sql } from 'drizzle-orm'
import { healthResponse } from '@/server/api-responses'
import { db } from '@/server/db/client'
import { defineRoute, json } from '@/server/http'

export const GET = defineRoute({
  access: { kind: 'public' },
  doc: {
    tag: 'Sistem',
    summary: 'Status aplikasi',
    description: 'Status 200 dengan ok bila database terhubung. Status 503 dengan unavailable bila tidak. Tidak memuat detail internal.',
    success: { status: 200, schema: healthResponse },
  },
  handler: async () => {
    const healthy = await db()
      .execute(sql`select 1`)
      .then(() => true)
      .catch(() => false)
    return json({ status: healthy ? 'ok' : 'unavailable' }, healthy ? 200 : 503)
  },
})
