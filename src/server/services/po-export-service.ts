import { AppError } from '@/domain/errors'
import { exportFileName, exportSheets, type ExportPo } from '@/domain/po/master-export'
import { orderKey } from '@/domain/sources/versions'
import { xlsxFile } from '@/domain/sources/xlsx-file'
import { recordAudit, type RequestMeta } from '../audit'
import { db } from '../db/client'
import type { AuthContext } from '../sessions'
import { activeMasterPoOrders } from './data-source-service'
import { loadPoState, type PoState } from './po-service'

const picked = (states: PoState[], ids: string[] | null): PoState[] => {
  if (ids === null) return states
  const byId = new Map(states.map(state => [state.row.id, state]))
  return ids.flatMap(id => byId.get(id) ?? [])
}

const exportPoOf = ({ row, producer, job, totals, item }: PoState, order: ExportPo['order']): ExportPo => ({
  status: item.status,
  producer: producer.name,
  order,
  code: row.productCode,
  ean13: row.ean13,
  perBox: row.perBox,
  box: row.box,
  total: totals.total,
  batchPrinted: (job?.batchLabels.length ?? 0) > 0,
  cartons: (job?.cartons ?? []).map(carton => ({ printed: carton.prints.length > 0, status: carton.status, onShipment: carton.shipmentId !== null })),
  origin: row.origin,
})

export const exportMasterPo = async (ctx: AuthContext, input: { ids: string[] | null }, meta: RequestMeta, now = new Date()): Promise<{ name: string; bytes: Uint8Array }> => {
  if (!ctx.permissions.includes('purchase.manage')) throw new AppError('FORBIDDEN')
  return db().transaction(async tx => {
    const orders = new Map((await activeMasterPoOrders(tx)).map(order => [orderKey(order), order]))
    const rows = picked(await loadPoState(tx, now), input.ids).flatMap(state => {
      const order = orders.get(orderKey(state.row))
      return order ? [exportPoOf(state, order)] : []
    })
    if (rows.length === 0) throw new AppError('VALIDATION_FAILED', { message: 'Tidak ada PO yang bisa diekspor. Muat ulang halaman ini.' })
    const file = { name: exportFileName(now), bytes: xlsxFile(exportSheets(rows)) }
    await recordAudit(tx, meta, { action: 'po.exported', outcome: 'success', actorUserId: ctx.userId, actorSessionId: ctx.sessionId, targetType: 'purchase_order', after: { scope: input.ids === null ? 'semua' : 'tampilan', orders: rows.length } }, now)
    return file
  })
}
