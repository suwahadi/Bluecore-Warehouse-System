import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { periodOf } from '@/domain/report/team-report'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { teamReportPage } from '@/server/services/report-service'
import { TeamReportView } from './team-report-view'
import '../data/data.css'
import '../po/po.css'
import './reports.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('report.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Laporan Tim · Bluecore', canOpen)

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ periode?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const data = await teamReportPage(session, periodOf((await searchParams).periode))
  return (
    <WorkspaceShell session={session} activeHref="/reports" title="Laporan Tim">
      <TeamReportView data={data} />
    </WorkspaceShell>
  )
}
