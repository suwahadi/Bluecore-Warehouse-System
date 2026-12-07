import { recordingDetailResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { recordingDetail } from '@/server/services/recording-archive-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'video.read' },
  doc: {
    tag: 'Rekaman',
    summary: 'Detail satu rekaman packing beserta penanda waktu, barang, pembatalan, dan Legal hold',
    description: 'Rekaman produsen lain dijawab tidak ditemukan untuk Admin. canReleaseHold menyatakan apakah akun ini boleh melepas Legal hold rekaman ini.',
    success: { status: 200, schema: recordingDetailResponse },
  },
  handler: async ({ ctx, params }) => json(await recordingDetail(ctx, pathId(params))),
})
