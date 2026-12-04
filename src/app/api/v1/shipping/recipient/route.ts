import { recipientEnvelope } from '@/server/api-responses'
import { recipientBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { shippingRecipient, updateRecipient } from '@/server/services/shipping-contact-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'shipping.read' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Membaca data penerima surat jalan',
    description: 'Penerima yang sama untuk semua produsen. Versi 0 dan recipient null berarti belum diatur.',
    success: { status: 200, schema: recipientEnvelope },
  },
  handler: async () => json(await shippingRecipient()),
})

export const PUT = defineRoute({
  access: { kind: 'permission', permission: 'shipping.recipient' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Mengubah data penerima surat jalan',
    description: 'Wajib catatan perubahan. Kirim versi 0 untuk pengisian pertama. Surat jalan yang sudah dicetak tidak berubah.',
    stepUp: 'always',
    success: { status: 200, schema: recipientEnvelope },
    errors: ['VERSION_CONFLICT'],
  },
  body: recipientBody,
  handler: async ({ ctx, body, meta }) => json(await updateRecipient(ctx, body, meta)),
})
