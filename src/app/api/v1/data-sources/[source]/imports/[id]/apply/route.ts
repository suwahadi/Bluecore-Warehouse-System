import { dataSourceEnvelope } from '@/server/api-responses'
import { importApplyBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId, sourceParam } from '@/server/route-params'
import { applyImport } from '@/server/services/data-source-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: {
    tag: 'Sumber data',
    summary: 'Menyimpan hasil periksa sebagai versi baru yang dipakai',
    description:
      'Ditolak bila hasil periksa punya masalah, sudah kedaluwarsa, atau sumbernya sudah berubah sejak diperiksa. Untuk Master PO, replace berisi kunci PO berbeda yang dipilih Ganti (produsen:nomor); PO berbeda lain diabaikan, PO baru ditambahkan, dan PO yang tidak ada di file tetap dipakai. PO yang pernah dihapus ditambahkan lagi hanya bila includeDeleted diisi, dan PO yang pernah di-reject tidak tertimpa data file. Server menghitung ulang rencana dan kunci label tercetak. Sumber lain menolak replace yang berisi.',
    success: { status: 200, schema: dataSourceEnvelope },
    errors: ['VERSION_CONFLICT'],
    stepUp: 'always',
  },
  body: importApplyBody,
  maxBodyBytes: 4 * 1024 * 1024,
  handler: async ({ ctx, params, body, meta }) => json({ source: await applyImport(ctx, sourceParam(params), pathId(params), { note: body.note ?? null, replace: body.replace ?? [], includeDeleted: body.includeDeleted ?? false }, meta) }),
})
