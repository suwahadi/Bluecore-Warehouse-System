import { AppError } from './errors'
import { roleNeedsProducer, type Role } from './roles'

export const ACCOUNT_STATUSES = ['active', 'invited', 'inactive'] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string> = {
  active: 'Aktif',
  invited: 'Undangan',
  inactive: 'Nonaktif',
}

export type AccountRef = { role: Role; producerId: string | null }

export const canView = (actor: AccountRef, target: AccountRef): boolean =>
  actor.role === 'superadmin' || (actor.role === 'admin' && actor.producerId !== null && target.producerId === actor.producerId)

export const canManage = (actor: AccountRef, target: AccountRef): boolean =>
  actor.role === 'superadmin'
    ? target.role === 'superadmin' || target.role === 'admin'
    : actor.role === 'admin' && target.role === 'staff' && actor.producerId !== null && target.producerId === actor.producerId

export const assertNotSelf = (actorUserId: string, targetUserId: string): void => {
  if (actorUserId === targetUserId) throw new AppError('SELF_CHANGE_FORBIDDEN')
}

export const assertSuperadminRemains = (activeSuperadminsAfterChange: number): void => {
  if (activeSuperadminsAfterChange < 1) throw new AppError('LAST_SUPERADMIN')
}

export const assertProducerAdminRemains = (activeAdminsAfterChange: number, producerName: string): void => {
  if (activeAdminsAfterChange < 1) throw new AppError('LAST_PRODUCER_ADMIN', { message: `Sisakan setidaknya satu admin aktif untuk ${producerName}.` })
}

export type SignInState = { status: AccountStatus; role: Role; producerStatus: 'active' | 'inactive' | null }

export const assertCanSignIn = (account: SignInState): void => {
  if (account.status !== 'active') throw new AppError('ACCOUNT_INACTIVE')
  if (roleNeedsProducer(account.role) && account.producerStatus !== 'active') throw new AppError('PRODUCER_INACTIVE')
}
