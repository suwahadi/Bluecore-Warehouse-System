import { recordingHoldBody } from '@/server/api-schemas'
import { recordingDetailResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { setRecordingHold } from '@/server/services/recording-play-service'

export const PUT = defineRoute({
  access: { kind: 'permission', permission: 'video.hold' },
  doc: {
    tag: 'Rekaman',
    summary: 'Memasang atau melepas Legal hold pada rekaman',
    description:
      'Rekaman ber-Legal hold tidak dihapus pembersihan 90 hari. Tanda yang dipasang Superadmin hanya bisa dilepas Superadmin; tanda Admin bisa dilepas Admin produsen itu atau Superadmin. Memasang tanda yang sudah ada tidak mengganti pemasangnya. Rekaman yang videonya sudah terhapus tidak bisa ditandai.',
    success: { status: 200, schema: recordingDetailResponse },
  },
  body: recordingHoldBody,
  handler: async ({ ctx, params, body, meta }) => json(await setRecordingHold(ctx, pathId(params), body.hold, meta)),
})
