import type { Executor } from './db/client'
import { auditEvents } from './db/schema'

export const AUDIT_ACTIONS = [
  'auth.login',
  'auth.logout',
  'auth.session_revoked',
  'auth.password_changed',
  'auth.step_up',
  'user.created',
  'user.updated',
  'user.role_changed',
  'user.deactivated',
  'user.activated',
  'user.password_reset',
  'producer.created',
  'producer.updated',
  'station.created',
  'station.updated',
  'data_source.imported',
  'data_source.restored',
  'po.created',
  'po.updated',
  'po.deleted',
  'po.rejected',
  'po.exported',
  'po.lots_saved',
  'po.labels_printed',
  'po.barcode_shifted',
  'po.batch_labels_printed',
  'reprint.requested',
  'reprint.approved',
  'reprint.rejected',
  'po.label_reprinted',
  'packing.taken_over',
  'packing.qa_saved',
  'packing.hold_reported',
  'packing.cancelled',
  'packing.closed',
  'packing.retargeted',
  'packing.unpacked',
  'shipping.sender_updated',
  'shipping.recipient_updated',
  'shipment.printed',
  'shipment.delivered',
  'shipment.cancelled',
  'shipment.unvalidated',
  'shipment.reprint_requested',
  'shipment.reprinted',
  'announcement.created',
  'announcement.deleted',
  'recording.uploaded',
  'recording.viewed',
  'recording.hold_set',
  'recording.hold_released',
  'recording.purged',
  'access.denied',
] as const

export type AuditAction = (typeof AUDIT_ACTIONS)[number]

export type RequestMeta = {
  requestId: string
  ip: string
  userAgent: string
}

export type AuditEntry = {
  action: AuditAction
  outcome: 'success' | 'denied' | 'failed'
  actorUserId?: string | null
  actorSessionId?: string | null
  targetType?: string
  targetId?: string
  reason?: string | null
  before?: unknown
  after?: unknown
}

export const recordAudit = async (executor: Executor, meta: RequestMeta, entry: AuditEntry, now = new Date()): Promise<void> => {
  await executor.insert(auditEvents).values({
    occurredAt: now,
    action: entry.action,
    outcome: entry.outcome,
    actorUserId: entry.actorUserId ?? null,
    actorSessionId: entry.actorSessionId ?? null,
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    reason: entry.reason ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    ip: meta.ip.slice(0, 45),
    userAgent: meta.userAgent.slice(0, 255),
    requestId: meta.requestId,
  })
}
