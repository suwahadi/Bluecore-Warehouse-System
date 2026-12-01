import { poCheck } from '@/server/api-responses'
import { poCheckBody } from '@/server/api-schemas'
import { defineRoute, json } from '@/server/http'
import { checkPurchaseOrder } from '@/server/services/po-service'

export const POST = defineRoute({
  access: { kind: 'permission', permission: 'purchase.manage' },
  doc: { tag: 'PO', summary: 'Memeriksa isian Buat atau Ubah PO tanpa menyimpan', success: { status: 200, schema: poCheck } },
  body: poCheckBody,
  handler: async ({ ctx, body }) => {
    const { editId, ...input } = body
    return json(await checkPurchaseOrder(ctx, input, editId))
  },
})
