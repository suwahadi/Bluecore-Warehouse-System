import { importReviewEnvelope } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { sourceParam } from '@/server/route-params'
import { startImport } from '@/server/services/data-source-service'
import { MAX_FILE_BYTES } from '@/domain/sources/upload'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: {
    tag: 'Sumber data',
    summary: 'Mengunggah file sumber data dan menampilkan hasil periksa',
    description: 'File .xlsx, .xlsm, atau .csv maksimal 80 MB. Belum mengubah data: hasil periksa berlaku 30 menit dan disimpan lewat apply. Kolom harga Master PO tidak dibaca. Untuk Master PO, hasil periksa memuat rencana penggabungan (merge): jumlah PO sama persis, PO berbeda dengan kolom yang berbeda, alasan kunci, dan catatan, serta laporan tab (tabs).',
    success: { status: 201, schema: importReviewEnvelope },
  },
  upload: { maxBytes: MAX_FILE_BYTES },
  handler: async ({ ctx, params, upload }) => json({ review: await startImport(ctx, sourceParam(params), upload!) }, 201),
})
