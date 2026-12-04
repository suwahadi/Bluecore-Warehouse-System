import { monitorEnvelope } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { monitorSnapshot } from '@/server/services/overview-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'monitor.view' },
  doc: {
    tag: 'Monitor',
    summary: 'Angka Monitor kardus produsen sendiri',
    description: 'Lima angka lingkaran Monitor untuk produsen Admin. Dipanggil ulang tiap 30 detik oleh layar Monitor.',
    success: { status: 200, schema: monitorEnvelope },
  },
  handler: async ({ ctx }) => json(await monitorSnapshot(ctx)),
})
