import { redirect } from 'next/navigation'
import { navFor } from '@/components/workspace/nav'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { currentSession } from '@/server/page-session'
import { StaffShell } from '@/components/staff/staff-shell'
import { packableCount } from '@/server/services/packing-service'
import { pendingReprints } from '@/server/services/reprint-service'
import { StaffHome } from './staff-home'
import { PageHeading } from '@/components/workspace/page-heading'
import { config } from '@/server/config'
import { adminDashboard } from '@/server/services/overview-service'
import { AdminDashboard } from './admin-dashboard'
import { superadminHome } from '@/server/services/superadmin-home-service'
import { SuperadminHome } from './superadmin-home'
import '@/components/workspace/data-sheet.css'
import './data/data.css'
import './po/po.css'
import './po/label.css'
import './admin-dashboard.css'
import './superadmin-home.css'

export default async function HomePage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (session.role === 'staff') {
    return (
      <StaffShell session={session} activeHref="/">
        <StaffHome session={session} packable={await packableCount(session)} now={new Date()} />
      </StaffShell>
    )
  }
  const title = navFor(session.role, session.permissions)[0]?.items[0]?.label ?? 'Beranda'
  if (session.role === 'admin') {
    return (
      <WorkspaceShell session={session} activeHref="/" title={title}>
        <PageHeading crumbs={[{ label: 'Home' }]} title="Dashboard" description="PO dan kardus." />
        <AdminDashboard data={await adminDashboard(session)} username={session.username} tomJerry={config().labelBatchTomJerry} />
      </WorkspaceShell>
    )
  }
  const [cards, requests] = await Promise.all([superadminHome(session), pendingReprints(session, 'menunggu')])
  return (
    <WorkspaceShell session={session} activeHref="/" title={title}>
      <SuperadminHome cards={cards} requests={requests} />
    </WorkspaceShell>
  )
}
