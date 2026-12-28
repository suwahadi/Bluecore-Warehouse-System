import { poExportBody } from '@/server/api-schemas'
import { defineRoute } from '@/server/http'
import { exportMasterPo } from '@/server/services/po-export-service'

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'purchase.manage' },
  doc: {
    tag: 'PO',
    summary: 'Ekspor Master PO ke Excel',
    description: 'Tanpa harga, satu lembar per produsen. ids null berarti semua PO, termasuk PO Tersimpan yang selesai; ids berisi daftar berarti hanya PO itu dengan urutan yang sama. File bisa diimpor balik lewat Impor Master PO.',
    success: { status: 200, contentType: XLSX },
  },
  body: poExportBody,
  maxBodyBytes: 512 * 1024,
  handler: async ({ ctx, body, meta }) => {
    const { name, bytes } = await exportMasterPo(ctx, body, meta)
    return new Response(new Uint8Array(bytes), { status: 200, headers: { 'content-type': XLSX, 'content-disposition': `attachment; filename="${name}"` } })
  },
})
