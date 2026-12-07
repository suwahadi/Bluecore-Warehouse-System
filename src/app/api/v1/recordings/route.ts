import { recordingListQuery } from '@/server/api-schemas'
import { recordingPage } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { listRecordings } from '@/server/services/recording-archive-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'video.read' },
  doc: {
    tag: 'Rekaman',
    summary: 'Daftar arsip rekaman packing dengan cari, filter, dan halaman',
    description:
      'Admin hanya melihat rekaman produsennya; Superadmin melihat semua produsen atau satu produsen lewat produsen. cari mencocokkan nomor PO, kode kardus, BARCODE KARDUS hasil scan, dan nama produk. tanggal adalah tanggal rekam WIB (YYYY-MM-DD). Urutan terbaru dulu, 25 baris per halaman. counts dihitung atas cakupan produsen tanpa filter lain.',
    success: { status: 200, schema: recordingPage },
  },
  query: recordingListQuery,
  handler: async ({ ctx, query }) => json(await listRecordings(ctx, query)),
})
