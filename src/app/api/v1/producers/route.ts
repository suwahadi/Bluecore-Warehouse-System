import { producerEnvelope, producerList } from '@/server/api-responses'
import { createProducerBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { createProducer, listProducers } from '@/server/services/producer-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'producer.read' },
  doc: { tag: 'Produsen', summary: 'Daftar produsen beserta jumlah admin aktif', success: { status: 200, schema: producerList } },
  handler: async () => json({ items: await listProducers() }),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'producer.manage' },
  doc: {
    tag: 'Produsen',
    summary: 'Menambah produsen',
    description:
      'Kode tepat 4 huruf, unik, dipakai di nomor PO dan kode kardus. Nama tidak boleh sama dengan produsen lain (huruf besar-kecil dianggap sama). Nomor manufacturer (1–99) dipakai di BN, nama label di stiker kardus, dan blok ID barcode (0–9, unik) di ID barcode PO. Bila nomor manufacturer tidak dikirim, server memakai nomor tertinggi + 1 (paling tinggi 88). Wajib catatan perubahan.',
    stepUp: 'always',
    success: { status: 201, schema: producerEnvelope },
    errors: ['DUPLICATE'],
  },
  body: createProducerBody,
  handler: async ({ ctx, body, meta }) => json({ producer: await createProducer(ctx, body, meta) }, 201),
})
