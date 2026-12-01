import { stationEnvelope } from '@/server/api-responses'
import { updateStationBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { updateStation } from '@/server/services/station-service'

export const PATCH = defineRoute({
  access: { kind: 'permission', permission: 'station.manage' },
  doc: { tag: 'Stasiun', summary: 'Mengubah nama atau status stasiun packing', success: { status: 200, schema: stationEnvelope }, errors: ['VERSION_CONFLICT'] },
  body: updateStationBody,
  handler: async ({ ctx, body, params, meta }) => json({ station: await updateStation(ctx, pathId(params), body, meta) }),
})
