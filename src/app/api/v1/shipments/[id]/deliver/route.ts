import { shipmentDelivered } from '@/server/api-responses'
import { deliverFields } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { deliverShipment, parseCartonIds, parseReading } from '@/server/services/shipment-delivery-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'shipping.manage' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Memvalidasi surat jalan menjadi Terkirim',
    description:
      'Kirim multipart/form-data: reading (JSON hasil pembacaan file di browser: method pdf atau ocr, pages, number = nomor surat jalan yang terbaca; harus sama dengan nomor surat jalan ini), version, cartonIds (array JSON id kardus yang terbaca di surat jalan), note opsional, dan 1–5 file di kunci files (PDF, PNG, atau JPG; masing-masing paling besar 10 MB; jenis dari isi file). Kardus surat jalan yang tidak dikirim kembali Selesai packing. Hasil pembacaan dicatat di audit.',
    success: { status: 200, schema: shipmentDelivered },
    errors: ['VERSION_CONFLICT'],
  },
  form: { maxBytes: 51 * 1024 * 1024, fields: deliverFields },
  handler: async ({ ctx, params, form, meta }) =>
    json(await deliverShipment(ctx, pathId(params), { reading: parseReading(form.fields.reading), version: Number(form.fields.version), cartonIds: parseCartonIds(form.fields.cartonIds), note: form.fields.note?.trim() || null, files: form.files }, meta)),
})
