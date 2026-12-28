import { poDetailEnvelope, poItemEnvelope } from '@/server/api-responses'
import { poDeleteBody, poEditBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { pathId } from '@/server/route-params'
import { deletePurchaseOrder, purchaseOrderDetail, updatePurchaseOrder } from '@/server/services/po-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'purchase.read' },
  doc: { tag: 'PO', summary: 'Detail PO dengan batch, kardus, dan status', success: { status: 200, schema: poDetailEnvelope }, errors: ['NOT_FOUND'] },
  handler: async ({ ctx, params }) => json({ purchaseOrder: await purchaseOrderDetail(ctx, pathId(params)) }),
})

export const PATCH = defineRoute({
  access: { kind: 'permission', permission: 'purchase.manage' },
  doc: { tag: 'PO', summary: 'Mengubah PO sebagai versi baru Master PO', description: 'Wajib alasan dan konfirmasi password Superadmin.', success: { status: 200, schema: poItemEnvelope }, errors: ['NOT_FOUND'], stepUp: 'always' },
  body: poEditBody,
  handler: async ({ ctx, params, body, meta }) => {
    const { reason, ...input } = body
    return json({ purchaseOrder: await updatePurchaseOrder(ctx, pathId(params), input, reason, meta) })
  },
})

export const DELETE = defineRoute({
  access: { kind: 'permission', permission: 'purchase.manage' },
  doc: { tag: 'PO', summary: 'Menghapus PO dari Master PO yang dipakai', description: 'PO yang belum diproses dihapus tanpa alasan dan tanpa password. PO yang sudah diproses atau pernah di-reject wajib alasan dan konfirmasi password. Ditolak bila ada kardus yang sedang dipacking, sudah terkirim, atau masuk surat jalan. Versi sebelumnya bisa dipulihkan.', success: { status: 204 }, errors: ['NOT_FOUND', 'STEP_UP_REQUIRED'] },
  body: poDeleteBody,
  handler: async ({ ctx, params, body, meta }) => {
    await deletePurchaseOrder(ctx, pathId(params), { reason: body.reason ?? null, issue: body.issue }, meta)
    return json(null, 204)
  },
})
