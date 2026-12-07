import { packingMessage } from '@/server/api-responses'
import { closeCartonBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { closeCarton } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Menutup kardus: BARCODE KARDUS, jumlah scan, berat, dan data rekaman diperiksa, lalu kardus Selesai packing',
    description: 'Hanya akun yang membuka kardus dengan openId yang sama. Server mencatat data rekaman beserta penanda waktunya (markers, opsional) ke arsip rekaman; videonya tetap di folder PC stasiun sampai diunggah. Kirim ulang dengan rekaman yang sama tidak mengubah apa pun.',
    success: { status: 200, schema: packingMessage },
    errors: ['FORBIDDEN'],
  },
  body: closeCartonBody,
  handler: async ({ ctx, params, body, meta }) => json(await closeCarton(ctx, pathId(params), body.openId, { scanned: body.scanned, weightGrams: body.weightGrams, recording: body.recording, labelText: body.labelText, weightConfirmation: body.weightConfirmation, wrongScans: body.wrongScans, typedInputs: body.typedInputs, markers: body.markers }, meta)),
})
