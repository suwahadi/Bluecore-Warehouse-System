import { packingStation } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { stationOverview } from '@/server/services/packing-service'

export const GET = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Panel stasiun: kardus selesai hari ini dan kardus yang menunggu dipacking',
    description: 'Admin dan Staf produsen. Superadmin ditolak.',
    success: { status: 200, schema: packingStation },
    errors: ['FORBIDDEN'],
  },
  handler: async ({ ctx }) => json(await stationOverview(ctx)),
})
