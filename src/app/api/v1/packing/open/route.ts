import { packingOpened } from '@/server/api-responses'
import { packingOpenBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { openCarton } from '@/server/services/packing-service'

export const POST = defineRoute({
  access: { kind: 'session' },
  doc: {
    tag: 'Packing',
    summary: 'Membuka kardus berikutnya dari NOMOR PO, atau kardus tertentu dari BARCODE KARDUS, dan menguncinya untuk akun ini',
    description: 'Admin dan Staf produsen pemilik kardus. Masukan berupa barcode NOMOR PO, nomor PO yang diketik, BARCODE KARDUS, atau kode kardus. Dari nomor PO dipilih kardus milik akun ini, lalu kardus isi penuh, kardus terakhir paling akhir. BARCODE KARDUS yang sudah selesai membuka kardus berikutnya. Superadmin ditolak.',
    success: { status: 200, schema: packingOpened },
    errors: ['FORBIDDEN'],
  },
  body: packingOpenBody,
  handler: async ({ ctx, body, meta }) => json(await openCarton(ctx, body, meta)),
})
