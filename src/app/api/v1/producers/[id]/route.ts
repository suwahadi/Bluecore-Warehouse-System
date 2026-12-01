import { producerEnvelope } from '@/server/api-responses'
import { updateProducerBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { updateProducer } from '@/server/services/producer-service'

export const PATCH = defineRoute({
  access: { kind: 'permission', permission: 'producer.manage' },
  doc: {
    tag: 'Produsen',
    summary: 'Mengubah data atau status produsen',
    description: 'Kode hanya bisa diubah selama produsen belum punya PO. Produsen nonaktif: akun Admin dan Staf produsen itu tidak bisa masuk, dan semua sesinya dicabut.',
    success: { status: 200, schema: producerEnvelope },
    errors: ['VERSION_CONFLICT', 'DUPLICATE'],
  },
  body: updateProducerBody,
  handler: async ({ ctx, body, params, meta }) => json({ producer: await updateProducer(ctx, pathId(params), body, meta) }),
})
