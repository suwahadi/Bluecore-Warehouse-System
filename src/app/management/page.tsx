import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { listProducers } from '@/server/services/producer-service'
import { listStations } from '@/server/services/station-service'
import { listAllUsers } from '@/server/services/user-service'
import { ManagementView, type ManagementTab } from './management-view'
import './management.css'
import './management-adjust.css'

const canOpen = (session: AuthContext): session is AuthContext & { role: 'superadmin' | 'admin' } => session.role !== 'staff' && session.permissions.includes('user.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Pengelolaan · Bluecore', canOpen)

const TABS_BY_ROLE: Record<'superadmin' | 'admin', ManagementTab[]> = {
  superadmin: ['users', 'producers', 'roles'],
  admin: ['users', 'stations', 'roles'],
}

export default async function ManagementPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const requested = (await searchParams).tab
  const tabs = TABS_BY_ROLE[session.role]
  const initialTab = tabs.find(tab => tab === requested) ?? 'users'
  const [users, producers, stations] = await Promise.all([
    listAllUsers(session),
    session.role === 'superadmin' ? listProducers() : Promise.resolve([]),
    session.role === 'admin' ? listStations(session) : Promise.resolve([]),
  ])
  const title = session.role === 'superadmin' ? 'Produsen & Akun' : 'Akun & Stasiun'
  return (
    <WorkspaceShell session={session} activeHref="/management" title={title}>
      <ManagementView
        actor={{ userId: session.userId, role: session.role, producerId: session.producer?.id ?? null, producerName: session.producer?.name ?? null }}
        users={users}
        producers={producers}
        stations={stations}
        initialTab={initialTab}
      />
    </WorkspaceShell>
  )
}
