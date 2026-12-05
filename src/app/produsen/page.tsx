import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { producerStockPage } from '@/server/services/producer-stock-service'
import { StockView } from './stock-view'
import '../data/data.css'
import '../po/po.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('producer.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Stok Produsen · Bluecore', canOpen)

export default async function StokProdusenPage({ searchParams }: { searchParams: Promise<{ produsen?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const [data, params] = await Promise.all([producerStockPage(session), searchParams])
  return (
    <WorkspaceShell session={session} activeHref="/produsen" title="Stok Produsen">
      <StockView data={data} initialProducer={Array.isArray(params.produsen) ? params.produsen[0] : params.produsen} />
    </WorkspaceShell>
  )
}
