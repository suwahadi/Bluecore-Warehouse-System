import { AppError } from '@/domain/errors'
import { permissionNeedsStepUp, roleHas, type Permission } from '@/domain/permissions'
import { stepUpIsFresh } from '@/domain/session-policy'
import type { AuthContext } from './sessions'

export const requirePermission = (ctx: AuthContext, permission: Permission, now = new Date()): void => {
  if (!roleHas(ctx.role, permission)) throw new AppError('FORBIDDEN')
  if (permissionNeedsStepUp(permission)) requireStepUp(ctx, now)
}

export const requireFreshPassword = (ctx: AuthContext, now = new Date()): void => {
  if (!stepUpIsFresh(ctx.stepUpUntil, now)) throw new AppError('STEP_UP_REQUIRED')
}

export const requireStepUp = (ctx: AuthContext, now = new Date()): void => {
  if (ctx.role !== 'superadmin') throw new AppError('FORBIDDEN')
  requireFreshPassword(ctx, now)
}
