import { dataSourceEnvelope, restorePreviewEnvelope } from '@/server/api-responses'
import { noteBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { sourceParam, versionParam } from '@/server/route-params'
import { restorePreview, restoreVersion } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: {
    tag: 'Sumber data',
    summary: 'Pratinjau pulihkan versi lama',
    description: 'Membandingkan versi lama dengan versi yang dipakai: baris baru, berubah, dan hilang (paling banyak 500 per kelompok), serta masalah dan peringatan. Tidak mengubah data.',
    success: { status: 200, schema: restorePreviewEnvelope },
  },
  handler: async ({ params }) => json({ preview: await restorePreview(sourceParam(params), versionParam(params)) }),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: {
    tag: 'Sumber data',
    summary: 'Memulihkan versi lama sebagai versi baru yang dipakai',
    description: 'Isi versi lama disalin menjadi versi baru. Ditolak bila isinya sama dengan versi yang dipakai atau melanggar aturan kunci PO.',
    success: { status: 200, schema: dataSourceEnvelope },
    stepUp: 'always',
  },
  body: noteBody,
  handler: async ({ ctx, params, body, meta }) => json({ source: await restoreVersion(ctx, sourceParam(params), versionParam(params), body.note ?? null, meta) }),
})
