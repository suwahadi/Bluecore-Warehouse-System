import { shipmentList, shipmentPrinted } from '@/server/api-responses'
import { shipmentPrintBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { listShipments, printShipment } from '@/server/services/shipment-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'shipping.read' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Riwayat surat jalan',
    description: 'Paling banyak 200 surat jalan, terbaru di atas menurut waktu terkirim atau waktu cetak. Admin melihat produsennya sendiri, Superadmin melihat semua.',
    success: { status: 200, schema: shipmentList },
  },
  handler: async ({ ctx }) => json({ items: await listShipments(ctx) }),
})

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'shipping.manage' },
  doc: {
    tag: 'Pengiriman',
    summary: 'Mencetak surat jalan',
    description:
      'Semua kardus Selesai packing yang belum masuk surat jalan dari PO terpilih masuk ke satu surat jalan. Satu produsen dan satu tanggal terbit per surat jalan. Isi lembar dibekukan saat cetak.',
    success: { status: 201, schema: shipmentPrinted },
  },
  body: shipmentPrintBody,
  handler: async ({ ctx, body, meta }) => json(await printShipment(ctx, body, meta), 201),
})
