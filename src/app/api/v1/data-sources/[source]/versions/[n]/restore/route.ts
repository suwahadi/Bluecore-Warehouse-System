import { dataSourceEnvelope, restorePreviewEnvelope } from '@/server/api-responses'
import { restoreBody, restorePreviewQuery } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { sourceParam, versionParam } from '@/server/route-params'
import { restorePreview, restoreVersion } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: {
    tag: 'Sumber data',
    summary: 'Pratinjau pulihkan versi lama',
    description: 'Membandingkan versi lama dengan versi yang dipakai: baris baru, berubah, dan hilang (paling banyak 500 per kelompok), serta masalah dan peringatan. Untuk Master PO, deleted berisi nomor PO yang pernah dihapus; PO itu ikut dihitung hanya bila includeDeleted=1. Tidak mengubah data.',
    success: { status: 200, schema: restorePreviewEnvelope },
  },
  query: restorePreviewQuery,
  handler: async ({ params, query }) => json({ preview: await restorePreview(sourceParam(params), versionParam(params), query.includeDeleted === '1') }),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: {
    tag: 'Sumber data',
    summary: 'Memulihkan versi lama sebagai versi baru yang dipakai',
    description: 'Isi versi lama disalin menjadi versi baru. Ditolak bila isinya sama dengan versi yang dipakai atau melanggar aturan kunci PO. PO yang pernah di-reject tetap memakai data terbitan aktifnya. PO yang pernah dihapus tidak ikut dipulihkan kecuali includeDeleted diisi.',
    success: { status: 200, schema: dataSourceEnvelope },
    stepUp: 'always',
  },
  body: restoreBody,
  handler: async ({ ctx, params, body, meta }) => json({ source: await restoreVersion(ctx, sourceParam(params), versionParam(params), { note: body.note ?? null, includeDeleted: body.includeDeleted ?? false }, meta) }),
})
