import { playLinkResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { playRecording } from '@/server/services/recording-play-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'video.read' },
  doc: {
    tag: 'Rekaman',
    summary: 'Meminta tautan putar video rekaman yang berlaku 15 menit',
    description:
      'Hanya rekaman berstatus Tersimpan. Dengan storage disk, tautan menuju GET /api/v1/recordings/{id}/file yang tetap memeriksa sesi; dengan storage S3, tautan adalah URL bertanda tangan yang kedaluwarsa pada expiresAt. Setiap permintaan dicatat di audit.',
    success: { status: 200, schema: playLinkResponse },
  },
  handler: async ({ ctx, params, meta }) => json(await playRecording(ctx, pathId(params), meta)),
})
