import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { SOURCE_KINDS } from '@/domain/sources/versions'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { listSources, listVersions, productCodeView, sourceHistory } from '@/server/services/data-source-service'
import { DataView, type DataTab } from './data-view'
import './data.css'
import './data-adjust.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('data.manage')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Hubungkan Data · Bluecore', canOpen)

const TABS: DataTab[] = ['sources', 'history', 'codes']

export default async function DataPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const requested = (await searchParams).tab
  const [sources, history, codes, versionLists] = await Promise.all([listSources(), sourceHistory(), productCodeView(), Promise.all(SOURCE_KINDS.map(source => listVersions(source)))])
  const versions = Object.fromEntries(SOURCE_KINDS.map((source, index) => [source, versionLists[index] ?? []]))
  return (
    <WorkspaceShell session={session} activeHref="/data" title="Hubungkan Data">
      <DataView sources={sources} history={history} codes={codes} versions={versions} initialTab={TABS.find(tab => tab === requested) ?? 'sources'} />
    </WorkspaceShell>
  )
}
