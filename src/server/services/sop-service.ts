import { asc } from 'drizzle-orm'
import type { Role } from '@/domain/roles'
import type { SopBundle, SopId } from '@/domain/sop/catalog'
import type { SopCartonRow } from '@/domain/sop/sop-table'
import { db } from '../db/client'
import { cartonStandards } from '../db/schema'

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

export const sopBundle = async (role: Role, sopIds: SopId[]): Promise<SopBundle> => ({
  sopIds,
  cartons: sopIds.includes('sop-karton') ? await activeCartonRows() : [],
  showDiffers: role === 'superadmin',
})
