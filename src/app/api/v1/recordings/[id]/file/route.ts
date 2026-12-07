import { RECORDING_MAX_BYTES } from '@/domain/recordings/rules'
import { recordingUploadResponse } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { recordingFile } from '@/server/services/recording-play-service'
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

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'video.read' },
  doc: {
    tag: 'Rekaman',
    summary: 'Membuka isi video rekaman untuk diputar di browser',
    description:
      'Dipakai tautan putar pada storage disk dan S3 dengan S3_PLAYBACK=app; aplikasi membaca isi dari disk atau bucket. Mendukung satu rentang lewat header Range (206, atau 416 bila di luar ukuran file) agar pemutar bisa lompat waktu. Tidak dicatat di audit; permintaan tautan putar yang dicatat. Rekaman produsen lain dijawab tidak ditemukan.',
    success: { status: 200, contentType: 'video/webm' },
  },
  handler: async ({ ctx, params, request }) => recordingFile(ctx, pathId(params), request.headers.get('range')),
})
