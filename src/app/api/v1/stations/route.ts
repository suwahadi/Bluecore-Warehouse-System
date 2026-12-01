import { stationEnvelope, stationList } from '@/server/api-responses'
import { createStationBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { createStation, listStations } from '@/server/services/station-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'station.read' },
  doc: { tag: 'Stasiun', summary: 'Daftar stasiun packing produsen sendiri', success: { status: 200, schema: stationList } },
  handler: async ({ ctx }) => json({ items: await listStations(ctx) }),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'station.manage' },
  doc: {
    tag: 'Stasiun',
    summary: 'Menambah stasiun packing',
    description: 'Kode ST-NN dibuat otomatis per produsen dari nomor tertinggi ditambah satu, maksimal ST-99.',
    success: { status: 201, schema: stationEnvelope },
    errors: ['DUPLICATE'],
  },
  body: createStationBody,
  handler: async ({ ctx, body, meta }) => json({ station: await createStation(ctx, body, meta) }, 201),
})
