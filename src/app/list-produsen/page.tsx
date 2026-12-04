import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { producerListPage } from '@/server/services/producer-list-service'
import { ProducerListView } from './producer-list-view'
import '../data/data.css'
import '../po/po.css'
import '../pengiriman/pengiriman.css'
import './list-produsen.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('producer.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('List Produsen · Bluecore', canOpen)

export default async function ListProdusenPage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const data = await producerListPage(session)
  return (
    <WorkspaceShell session={session} activeHref="/list-produsen" title="List Produsen">
      <ProducerListView data={data} username={session.username} />
    </WorkspaceShell>
  )
}
