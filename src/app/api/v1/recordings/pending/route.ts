import { pendingRecordingsResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pendingUploads } from '@/server/services/recording-upload-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'floor.packing' },
  doc: {
    tag: 'Rekaman',
    summary: 'Daftar rekaman produsen sendiri yang videonya masih menunggu diunggah',
    description: 'Dipakai kios stasiun untuk mengunggah video dari folder PC. Berisi rekaman yang belum tersimpan, tidak lebih dari 2048 MB, dan belum lewat 90 hari atau sedang Legal hold; terlama dulu, paling banyak 200. path adalah lokasi file di folder rekaman PC stasiun.',
    success: { status: 200, schema: pendingRecordingsResponse },
  },
  handler: async ({ ctx }) => json({ items: await pendingUploads(ctx) }),
})
