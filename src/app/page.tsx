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
import { systemNotes } from '@/server/services/system-notes-service'
import { SuperadminHome } from './superadmin-home'
import { AnnouncementBox } from '@/components/announcements/announcement-box'
import { AnnouncementWriter } from '@/components/announcements/announcement-writer'
import { defaultUntil, jakartaDay } from '@/domain/announcements'
import { announcementFeed, deletableAnnouncements } from '@/server/services/announcement-service'
import '@/components/workspace/data-sheet.css'
import './data/data.css'
import './po/po.css'
import './po/label.css'
import './admin-dashboard.css'
import './superadmin-home.css'
import '@/components/announcements/announcements.css'

export default async function HomePage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  const now = new Date()
  const today = jakartaDay(now)
  if (session.role === 'staff') {
    const [packable, announcements] = await Promise.all([packableCount(session), announcementFeed(session)])
    return (
      <StaffShell session={session} activeHref="/">
        <StaffHome session={session} packable={packable} now={now} announcements={announcements} today={today} />
      </StaffShell>
    )
  }
  const title = navFor(session.role, session.permissions)[0]?.items[0]?.label ?? 'Beranda'
  if (session.role === 'admin') {
    const [data, feed, deletable] = await Promise.all([adminDashboard(session), announcementFeed(session), deletableAnnouncements(session)])
    const writer = <AnnouncementWriter role="admin" label="Tulis pengumuman staf" className="ann-write" producers={[]} producerName={session.producer?.name ?? ''} deletable={deletable} today={today} until={defaultUntil(now)} />
    return (
      <WorkspaceShell session={session} activeHref="/" title={title}>
        <PageHeading crumbs={[{ label: 'Home' }]} title="Dashboard" description="PO dan kardus." />
        <AnnouncementBox items={feed} today={today} className="ann-admin" action={writer} />
        <AdminDashboard data={data} username={session.username} tomJerry={config().labelBatchTomJerry} />
      </WorkspaceShell>
    )
  }
  const [cards, notes, requests, deletable] = await Promise.all([superadminHome(session), systemNotes(session, now), pendingReprints(session, 'menunggu'), deletableAnnouncements(session)])
  return (
    <WorkspaceShell session={session} activeHref="/" title={title}>
      <SuperadminHome cards={cards} notes={notes} requests={requests} announcements={{ deletable, today, until: defaultUntil(now) }} />
    </WorkspaceShell>
  )
}
