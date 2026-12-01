import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ROLE_LABEL, type Role } from '@/domain/roles'

export function StatusPill({ tone, children }: { tone: 'green' | 'amber' | 'neutral' | 'red'; children: ReactNode }) {
  return (
    <span className={`op-pill op-${tone}`}>
      <i />
      {children}
    </span>
  )
}

export function RoleChip({ role }: { role: Role }) {
  return <span className={`op-role ${role === 'admin' ? 'admin' : ''}`}>{ROLE_LABEL[role]}</span>
}

export function EmptyState({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <div className="op-empty">
      <Icon size={28} />
      <strong>{title}</strong>
      <span>{hint}</span>
    </div>
  )
}
