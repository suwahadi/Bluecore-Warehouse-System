import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { AppError } from '@/domain/errors'
import type { Recipient, SenderContact } from '@/domain/shipping/sheet'
import { recordAudit, type RequestMeta } from '../audit'
import { db, type Executor } from '../db/client'
import { duplicateIndex } from '../db-errors'
import { appSettings, producers } from '../db/schema'
import { requireFreshPassword, requireStepUp } from '../guards'
import type { AuthContext } from '../sessions'

export const RECIPIENT_KEY = 'shipping.recipient'

export type SenderView = { producer: { id: string; code: string; name: string; labelName: string | null }; contact: SenderContact; version: number }

export type RecipientView = { recipient: Recipient | null; version: number }

type SenderInput = { version: number; name: string; address: string; phone: string; note: string }

type RecipientInput = { version: number; name: string; contact: string; address: string; phone: string; note: string }

const storedRecipient = z.object({ name: z.string(), contact: z.string(), address: z.string(), phone: z.string() })

const PRODUCER_MISSING = 'Produsen tidak ditemukan.'

const senderViewOf = (row: typeof producers.$inferSelect): SenderView => ({
  producer: { id: row.id, code: row.code, name: row.name, labelName: row.labelName },
  contact: { name: row.sjName, address: row.sjAddress, phone: row.sjPhone },
  version: row.version,
})

const requireOwnProducer = (ctx: AuthContext, producerId: string, message: string): void => {
  if (ctx.role === 'admin' && ctx.producer?.id !== producerId) throw new AppError('FORBIDDEN', { message })
}

const requireContactPassword = (ctx: AuthContext, now: Date): void => (ctx.role === 'superadmin' ? requireStepUp(ctx, now) : requireFreshPassword(ctx, now))

const blankAsNull = (value: string): string | null => (value === '' ? null : value)

export const senderContact = async (ctx: AuthContext, producerId: string): Promise<SenderView> => {
  requireOwnProducer(ctx, producerId, 'Admin hanya bisa melihat data produsennya sendiri.')
  const [row] = await db().select().from(producers).where(eq(producers.id, producerId))
  if (!row) throw new AppError('NOT_FOUND', { message: PRODUCER_MISSING })
  return senderViewOf(row)
}

export const updateSenderContact = async (ctx: AuthContext, producerId: string, input: SenderInput, meta: RequestMeta, now = new Date()): Promise<SenderView> => {
  requireOwnProducer(ctx, producerId, 'Admin hanya bisa mengubah data produsennya sendiri.')
  requireContactPassword(ctx, now)
  return db().transaction(async tx => {
    const [target] = await tx.select().from(producers).where(eq(producers.id, producerId)).for('update')
    if (!target) throw new AppError('NOT_FOUND', { message: PRODUCER_MISSING })
    if (target.version !== input.version) throw new AppError('VERSION_CONFLICT')
    const contact: SenderContact = { name: blankAsNull(input.name), address: blankAsNull(input.address), phone: blankAsNull(input.phone) }
    const version = target.version + 1
    await tx.update(producers).set({ sjName: contact.name, sjAddress: contact.address, sjPhone: contact.phone, version, updatedAt: now }).where(eq(producers.id, producerId))
    await recordAudit(
      tx,
      meta,
      {
        action: 'shipping.sender_updated',
        outcome: 'success',
        actorUserId: ctx.userId,
        actorSessionId: ctx.sessionId,
        targetType: 'producer',
        targetId: producerId,
        reason: input.note,
        before: { name: target.sjName, address: target.sjAddress, phone: target.sjPhone },
        after: contact,
      },
      now,
    )
    return senderViewOf({ ...target, sjName: contact.name, sjAddress: contact.address, sjPhone: contact.phone, version })
  })
}

export const readRecipient = async (executor: Executor): Promise<RecipientView> => {
  const [row] = await executor.select().from(appSettings).where(eq(appSettings.key, RECIPIENT_KEY))
  return row ? { recipient: storedRecipient.parse(row.value), version: row.version } : { recipient: null, version: 0 }
}

export const shippingRecipient = async (): Promise<RecipientView> => readRecipient(db())

export const updateRecipient = async (ctx: AuthContext, input: RecipientInput, meta: RequestMeta, now = new Date()): Promise<RecipientView> => {
  requireStepUp(ctx, now)
  const recipient: Recipient = { name: input.name, contact: input.contact, address: input.address, phone: input.phone }
  try {
    return await db().transaction(async tx => {
      const [row] = await tx.select().from(appSettings).where(eq(appSettings.key, RECIPIENT_KEY)).for('update')
      const current = row?.version ?? 0
      if (current !== input.version) throw new AppError('VERSION_CONFLICT')
      if (row) await tx.update(appSettings).set({ value: recipient, version: current + 1, updatedAt: now, updatedBy: ctx.userId }).where(eq(appSettings.key, RECIPIENT_KEY))
      else await tx.insert(appSettings).values({ key: RECIPIENT_KEY, value: recipient, version: 1, updatedAt: now, updatedBy: ctx.userId })
      await recordAudit(
        tx,
        meta,
        {
          action: 'shipping.recipient_updated',
          outcome: 'success',
          actorUserId: ctx.userId,
          actorSessionId: ctx.sessionId,
          targetType: 'app_setting',
          targetId: RECIPIENT_KEY,
          reason: input.note,
          before: row ? storedRecipient.parse(row.value) : null,
          after: recipient,
        },
        now,
      )
      return { recipient, version: current + 1 }
    })
  } catch (error) {
    if (duplicateIndex(error) !== null) throw new AppError('VERSION_CONFLICT')
    throw error
  }
}
