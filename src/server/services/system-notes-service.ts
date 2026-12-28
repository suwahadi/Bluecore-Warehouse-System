import { and, desc, eq, gt, lte } from 'drizzle-orm'
import { z } from 'zod'
import { AppError } from '@/domain/errors'
import { db } from '../db/client'
import { auditEvents } from '../db/schema'
import type { AuthContext } from '../sessions'

export type SystemNote = { at: string; number: string; producer: string; text: string }

const NOTE_DAYS = 30

const shiftRecord = z.object({ number: z.string(), producer: z.string(), batch: z.int(), from: z.int(), suffix: z.int() })

const batchText = (batch: number): string => String(batch).padStart(2, '0')

const noteText = ({ batch, from, suffix }: z.infer<typeof shiftRecord>): string =>
  batch === from
    ? `Kode kardus internal memakai akhiran ${suffix} karena kode sebelumnya pernah dipakai. BN yang tercetak tidak berubah.`
    : `Barcode kardus memakai urutan batch ${batchText(batch)} karena ${batchText(from)} pernah dipakai. BN yang tercetak tidak berubah.`

export const systemNotes = async (ctx: AuthContext, now = new Date()): Promise<SystemNote[]> => {
  if (ctx.role !== 'superadmin') throw new AppError('FORBIDDEN')
  const since = new Date(now.getTime() - NOTE_DAYS * 24 * 60 * 60 * 1000)
  const rows = await db()
    .select({ occurredAt: auditEvents.occurredAt, after: auditEvents.after })
    .from(auditEvents)
    .where(and(eq(auditEvents.action, 'po.barcode_shifted'), gt(auditEvents.occurredAt, since), lte(auditEvents.occurredAt, now)))
    .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
  return rows.flatMap(row => {
    const shift = shiftRecord.safeParse(row.after)
    return shift.success ? [{ at: row.occurredAt.toISOString(), number: shift.data.number, producer: shift.data.producer, text: noteText(shift.data) }] : []
  })
}
