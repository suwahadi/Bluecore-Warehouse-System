import { productCodeList } from '@/server/api-responses'
import { defineRoute, json } from '@/server/http'
import { productCodeView } from '@/server/services/data-source-service'

export const GET = defineRoute({
  access: { kind: 'permission', permission: 'data.manage' },
  doc: { tag: 'Sumber data', summary: 'Produk master beserta kode produk, awal BN, dan status pencocokan', success: { status: 200, schema: productCodeList } },
  handler: async () => json(await productCodeView()),
})
