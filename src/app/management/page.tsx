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
  superadmin: ['users', 'roles'],
  admin: ['users', 'stations', 'roles'],
}

const single = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value)

export default async function ManagementPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; tambah?: string | string[]; produsen?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const params = await searchParams
  const requested = single(params.tab)
  if (session.role === 'superadmin' && requested === 'producers') redirect('/list-produsen')
  const openAdminFor = session.role === 'superadmin' && single(params.tambah) === 'admin' ? (single(params.produsen) ?? '') : null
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
        openAdminFor={openAdminFor}
      />
    </WorkspaceShell>
  )
}
