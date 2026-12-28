import { asc, eq } from 'drizzle-orm'
import type { SopBundle, SopId } from '@/domain/sop/catalog'
import { sopCartonRows, type SopCartonRow } from '@/domain/sop/sop-table'
import { db } from '../db/client'
import { cartonStandards, producers } from '../db/schema'
import type { AuthContext } from '../sessions'

type SopViewer = Pick<AuthContext, 'role' | 'producer'>

const activeCartonRows = async (): Promise<SopCartonRow[]> =>
  db()
    .select({
      package: cartonStandards.package,
      size: cartonStandards.size,
      box: cartonStandards.box,
      perBox: cartonStandards.perBox,
      layout: cartonStandards.layout,
      layer: cartonStandards.layer,
      partition: cartonStandards.partitionNote,
    })
    .from(cartonStandards)
    .orderBy(asc(cartonStandards.position))

const manufacturerNoOf = async ({ producer }: SopViewer): Promise<number | null> => {
  if (!producer) return null
  const [row] = await db().select({ manufacturerNo: producers.manufacturerNo }).from(producers).where(eq(producers.id, producer.id))
  return row?.manufacturerNo ?? null
}

export const sopBundle = async (viewer: SopViewer, sopIds: SopId[]): Promise<SopBundle> => ({
  sopIds,
  cartons: sopIds.includes('sop-karton') ? sopCartonRows(await activeCartonRows(), viewer.role, await manufacturerNoOf(viewer)) : [],
  showDiffers: viewer.role === 'superadmin',
})
