import { defineRoute } from '@/server/http'
import { pathId } from '@/server/route-params'
import { contentDisposition, shipmentFile } from '@/server/services/shipment-delivery-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'shipping.read' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Membuka file surat jalan bertanda tangan',
    description: 'File dikirim inline dengan jenis dari isi file saat diunggah. Surat jalan produsen lain dijawab tidak ditemukan.',
    success: { status: 200, contentType: 'file' },
  },
  handler: async ({ ctx, params, meta }) => {
    const file = await shipmentFile(ctx, pathId(params), pathId(params, 'fileId'), meta)
    return new Response(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        'content-type': file.mime,
        'content-disposition': contentDisposition(file.name),
        'x-content-type-options': 'nosniff',
        'cache-control': 'private, no-store',
      },
    })
  },
})
