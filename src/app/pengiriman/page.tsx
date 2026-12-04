import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { shippingPage } from '@/server/services/shipment-service'
import { PengirimanView } from './pengiriman-view'
import '../data/data.css'
import '../po/po.css'
import './pengiriman.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('shipping.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Pengiriman · Bluecore', canOpen)

export default async function PengirimanPage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const data = await shippingPage(session)
  return (
    <WorkspaceShell session={session} activeHref="/pengiriman" title="Pengiriman">
      <PengirimanView data={data} role={session.role} username={session.username} />
    </WorkspaceShell>
  )
}
