import { randomUUID } from 'node:crypto'
import { createUserBody } from '../api-schemas'
import { recordAudit } from '../audit'
import { db } from '../db/client'
import { users } from '../db/schema'
import { hashPassword, newId, newTemporaryPassword } from '../security'
import { lockActiveSuperadminIds } from './user-service'

const parseOrThrow = <T>(result: { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } }): T => {
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'Isian tidak valid.')
  return result.data
}

export const bootstrapSuperadmin = async (rawName: string, rawUsername: string, now = new Date()) => {
  const name = parseOrThrow(createUserBody.shape.name.safeParse(rawName))
  const username = parseOrThrow(createUserBody.shape.username.safeParse(rawUsername))
  const temporaryPassword = newTemporaryPassword()
  const passwordHash = await hashPassword(temporaryPassword)
  return db().transaction(async tx => {
    if ((await lockActiveSuperadminIds(tx)).length > 0) throw new Error('Sudah ada superadmin aktif. Superadmin baru dibuat dari halaman pengelolaan akun.')
    const userId = newId()
    await tx.insert(users).values({
      id: userId,
      name,
      username,
      role: 'superadmin',
      status: 'active',
      passwordHash,
      mustChangePassword: true,
      passwordChangedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    await recordAudit(tx, { requestId: randomUUID(), ip: 'cli', userAgent: 'bootstrap:superadmin' }, {
      action: 'user.created',
      outcome: 'success',
      targetType: 'user',
      targetId: userId,
      reason: 'bootstrap',
      after: { name, username, role: 'superadmin' },
    }, now)
    return { userId, username, temporaryPassword }
  })
}
