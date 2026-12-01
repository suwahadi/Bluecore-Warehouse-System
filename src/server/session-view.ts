import { ROLE_LABEL } from '@/domain/roles'
import type { AuthContext } from './sessions'

export const sessionUser = (ctx: Pick<AuthContext, 'userId' | 'name' | 'username' | 'role' | 'producer' | 'stationCode'>) => ({
  id: ctx.userId,
  name: ctx.name,
  username: ctx.username,
  role: ctx.role,
  roleLabel: ROLE_LABEL[ctx.role],
  producer: ctx.producer,
  station: ctx.stationCode,
})

export const describeSession = (ctx: AuthContext) => ({
  user: sessionUser(ctx),
  permissions: ctx.permissions,
  mustChangePassword: ctx.mustChangePassword,
  stepUpUntil: ctx.stepUpUntil?.toISOString() ?? null,
  session: { idleExpiresAt: ctx.idleExpiresAt.toISOString(), absoluteExpiresAt: ctx.absoluteExpiresAt.toISOString() },
})
