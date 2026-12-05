import { stockSummaryOf, type StockSummary } from '@/domain/producer/stock'
import { requirePermission } from '../guards'
import type { AuthContext } from '../sessions'
import { producerRows } from './producer-list-service'
import { loadStockPos } from './producer-stock-service'

export type HomeCard = StockSummary & { id: string; name: string; poCount: number; admins: number; staff: number }

export const superadminHome = async (ctx: AuthContext): Promise<HomeCard[]> => {
  requirePermission(ctx, 'producer.read')
  const [rows, pos] = await Promise.all([producerRows(), loadStockPos()])
  const posOf = Map.groupBy(pos, po => po.producerId)
  return rows
    .filter(row => row.status === 'active')
    .map(row => ({ id: row.id, name: row.name, poCount: row.poCount, admins: row.activeAdmins, staff: row.activeStaff, ...stockSummaryOf(posOf.get(row.id) ?? []) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
}
