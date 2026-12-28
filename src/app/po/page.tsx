import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { config } from '@/server/config'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { listPurchaseOrders, purchaseOrderFormOptions } from '@/server/services/po-service'
import { ownReprints, pendingReprints } from '@/server/services/reprint-service'
import { storedPurchaseOrders } from '@/server/services/stored-po-service'
import { storedSearchText } from './po-filters'
import { PoView } from './po-view'
import '../data/data.css'
import './po.css'
import './label.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('purchase.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('PO · Bluecore', canOpen)

const single = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? '') : (value ?? ''))

export default async function PoPage({ searchParams }: { searchParams: Promise<{ produsen?: string | string[]; buat?: string | string[]; buka?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const params = await searchParams
  const canManage = session.permissions.includes('purchase.manage')
  const [items, options, requests, stored] = await Promise.all([
    listPurchaseOrders(session),
    canManage ? purchaseOrderFormOptions(session) : Promise.resolve(null),
    session.permissions.includes('reprint.decide') ? pendingReprints(session) : session.role === 'admin' ? ownReprints(session) : Promise.resolve([]),
    storedPurchaseOrders(session),
  ])
  const title = session.role === 'superadmin' ? 'Master PO' : 'PO'
  return (
    <WorkspaceShell session={session} activeHref="/po" title={title}>
      <PoView
        items={items}
        role={session.role}
        userId={session.userId}
        username={session.username}
        producerName={session.producer?.name ?? ''}
        producers={options?.producers ?? []}
        initialProducer={single(params.produsen)}
        options={options}
        openCreate={single(params.buat) === '1'}
        initialOpenId={single(params.buka)}
        requests={requests}
        stored={{ texts: stored.map(storedSearchText), finished: stored.filter(row => row.kind === 'selesai').length }}
        tomJerry={config().labelBatchTomJerry}
      />
    </WorkspaceShell>
  )
}
