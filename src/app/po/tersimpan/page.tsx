import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { currentSession, guardedMetadata } from '@/server/page-session'
import { purchaseOrderFormOptions } from '@/server/services/po-service'
import { storedPurchaseOrders } from '@/server/services/stored-po-service'
import type { AuthContext } from '@/server/sessions'
import { StoredView } from './stored-view'
import '../../data/data.css'
import '../po.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('purchase.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('PO Tersimpan · Bluecore', canOpen)

export default async function StoredPoPage({ searchParams }: { searchParams: Promise<{ cari?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const { cari } = await searchParams
  const [rows, options] = await Promise.all([storedPurchaseOrders(session), session.permissions.includes('purchase.manage') ? purchaseOrderFormOptions(session) : Promise.resolve(null)])
  return (
    <WorkspaceShell session={session} activeHref="/po" title="PO Tersimpan">
      <StoredView rows={rows} role={session.role} userId={session.userId} options={options} initialQuery={(Array.isArray(cari) ? cari[0] : cari) ?? ''} />
    </WorkspaceShell>
  )
}
