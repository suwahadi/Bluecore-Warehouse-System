import { senderEnvelope } from '@/server/api-responses'
import { senderContactBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { senderContact, updateSenderContact } from '@/server/services/shipping-contact-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'shipping.sender' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Membaca data pengirim surat jalan produsen',
    description: 'Nama, alamat, dan telp pengirim yang dicetak di surat jalan. Admin hanya bisa membaca produsennya sendiri.',
    success: { status: 200, schema: senderEnvelope },
  },
  handler: async ({ ctx, params }) => json({ sender: await senderContact(ctx, pathId(params)) }),
})

export const PUT = defineRoute({
  access: { kind: 'permission', permission: 'shipping.sender' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Mengubah data pengirim surat jalan produsen',
    description: 'Wajib catatan perubahan. Admin hanya untuk produsennya sendiri dan wajib konfirmasi password akun ini. Surat jalan yang sudah dicetak tidak berubah.',
    stepUp: 'always',
    success: { status: 200, schema: senderEnvelope },
    errors: ['VERSION_CONFLICT'],
  },
  body: senderContactBody,
  handler: async ({ ctx, body, params, meta }) => json({ sender: await updateSenderContact(ctx, pathId(params), body, meta) }),
})
