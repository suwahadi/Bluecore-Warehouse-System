'use client'

import { useMemo, useState } from 'react'
import { Monitor, Pencil, ShieldCheck, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, RoleChip, StatusPill } from '@/components/workspace/badges'
import { Panel, SearchField } from '@/components/workspace/panel'
import { ACCOUNT_STATUS_LABEL, canManage, type AccountStatus } from '@/domain/account'
import { ROLE_LABEL, ROLES, type Role } from '@/domain/roles'
import { initials } from '@/lib/format'
import type { ProducerView } from '@/server/services/producer-service'
import type { UserSummary } from '@/server/services/user-service'
import type { Actor } from './management-view'

const STATUS_TONE: Record<AccountStatus, 'green' | 'amber' | 'neutral'> = { active: 'green', invited: 'amber', inactive: 'neutral' }

type AccountsTabProps = { actor: Actor; users: UserSummary[]; producers: ProducerView[]; onEdit: (user: UserSummary) => void }

export function AccountsTab({ actor, users, producers, onEdit }: AccountsTabProps) {
  const superadmin = actor.role === 'superadmin'
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<Role | 'all'>('all')
  const [producerId, setProducerId] = useState('all')
  const actorRef = { role: actor.role, producerId: actor.producerId }

  const visible = useMemo(() => {
    const needle = query.toLowerCase()
    return users.filter(
      user =>
        `${user.name} ${user.email ?? ''} ${user.username} ${user.producer?.name ?? ''}`.toLowerCase().includes(needle) &&
        (role === 'all' || user.role === role) &&
        (producerId === 'all' || user.producer?.id === producerId),
    )
  }, [users, query, role, producerId])

  const filtered = query !== '' || role !== 'all' || producerId !== 'all'

  return (
    <Panel
      title={superadmin ? 'Akun semua produsen' : `Akun ${actor.producerName ?? ''}`.trim()}
      description={superadmin ? 'Akun staf hanya dapat dilihat di sini.' : 'Akun admin hanya dapat dilihat di sini.'}
      tools={
        <>
          <SearchField label="Cari user" placeholder="Cari nama atau username..." value={query} onChange={setQuery} />
          <select aria-label="Filter peran" value={role} onChange={event => setRole(event.target.value as Role | 'all')}>
            <option value="all">Semua peran</option>
            {ROLES.filter(item => superadmin || item !== 'superadmin').map(item => (
              <option key={item} value={item}>
                {ROLE_LABEL[item]}
              </option>
            ))}
          </select>
          {superadmin && (
            <select aria-label="Filter produsen" value={producerId} onChange={event => setProducerId(event.target.value)}>
              <option value="all">Semua produsen</option>
              {producers.map(producer => (
                <option key={producer.id} value={producer.id}>
                  {producer.name}
                </option>
              ))}
            </select>
          )}
          {filtered && (
            <Button
              variant="outline"
              onClick={() => {
                setQuery('')
                setRole('all')
                setProducerId('all')
              }}
            >
              Hapus filter
            </Button>
          )}
        </>
      }
      footer={
        <div className="op-table-footer">
          <span>{visible.length} akun</span>
          <span>
            <ShieldCheck size={14} />
            Akses berdasarkan peran
          </span>
        </div>
      }
    >
      <Table className="op-data-table">
        <TableHeader>
          <TableRow>
            <TableHead>Nama</TableHead>
            <TableHead>Peran</TableHead>
            <TableHead>Produsen</TableHead>
            <TableHead>Stasiun</TableHead>
            <TableHead>Status akses</TableHead>
            <TableHead className="op-right">Tindakan</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map(user => (
            <TableRow key={user.id}>
              <TableCell>
                <div className="op-user-cell">
                  <div className={`avatar ${user.role === 'staff' ? '' : 'mint'}`}>{initials(user.name)}</div>
                  <span>
                    <strong>{user.name}</strong>
                    <small>{user.username}</small>
                    {user.producer && <small className="op-keycode">Key code {user.producer.code}</small>}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <RoleChip role={user.role} />
              </TableCell>
              <TableCell>{user.producer?.name ?? 'Bluecore'}</TableCell>
              <TableCell>
                <span className="op-subtle">
                  <Monitor size={14} />
                  {user.station?.code ?? '—'}
                </span>
              </TableCell>
              <TableCell>
                <StatusPill tone={STATUS_TONE[user.status]}>{ACCOUNT_STATUS_LABEL[user.status]}</StatusPill>
              </TableCell>
              <TableCell>
                <div className="op-row-actions">
                  {canManage(actorRef, { role: user.role, producerId: user.producer?.id ?? null }) && (
                    <button type="button" aria-label={`Edit ${user.name}`} onClick={() => onEdit(user)}>
                      <Pencil size={16} />
                    </button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {visible.length === 0 && (
            <TableRow>
              <TableCell colSpan={6}>
                <EmptyState icon={Users} title="Akun tidak ditemukan" hint="Ubah pencarian atau filter." />
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </Panel>
  )
}
