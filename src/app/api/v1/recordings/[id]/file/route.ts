import { RECORDING_MAX_BYTES } from '@/domain/recordings/rules'
import { recordingUploadResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { uploadRecording } from '@/server/services/recording-upload-service'

export const PUT = defineRoute({
  access: { kind: 'permission', permission: 'floor.packing' },
  doc: {
    tag: 'Rekaman',
    summary: 'Mengunggah video rekaman packing dari folder PC stasiun ke server',
    description:
      'Isi file dikirim apa adanya (application/octet-stream) dengan Content-Length sama dengan ukuran yang dicatat saat kardus ditutup, paling besar 2048 MB. Server menghitung SHA-256 sambil menyimpan; bila ukuran atau sidik file berbeda dari catatan, file dibuang dan permintaan ditolak. Rekaman yang sudah tersimpan dijawab uploaded false tanpa ditulis ulang. Rekaman yang lewat 90 hari tanpa Legal hold ditolak. Hanya rekaman produsen akun ini.',
    success: { status: 200, schema: recordingUploadResponse },
  },
  stream: { maxBytes: RECORDING_MAX_BYTES },
  handler: async ({ ctx, params, stream, meta }) => json(await uploadRecording(ctx, pathId(params), stream!, meta)),
})
