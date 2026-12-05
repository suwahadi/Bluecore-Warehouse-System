import { announcementEnvelope } from '@/server/api-responses'
import { announcementBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { createAnnouncement } from '@/server/services/announcement-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'announcement.write' },
  doc: {
    tag: 'Pengumuman',
    summary: 'Menulis pengumuman',
    description:
      'Superadmin menulis untuk Admin produsen aktif yang dipilih di producerIds. Admin menulis untuk Staf produsennya sendiri tanpa producerIds. Isi 1–300 karakter sesudah spasi di tepi dipangkas. Berlaku sampai berupa tanggal YYYY-MM-DD, paling cepat hari ini dan paling lama 90 hari dari hari ini (WIB).',
    success: { status: 201, schema: announcementEnvelope },
  },
  body: announcementBody,
  handler: async ({ ctx, body, meta }) => json({ announcement: await createAnnouncement(ctx, body, meta) }, 201),
})
