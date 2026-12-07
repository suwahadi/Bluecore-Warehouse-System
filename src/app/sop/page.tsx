import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import { initialSopId, sopsForRole } from '@/domain/sop/catalog'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { sopBundle } from '@/server/services/sop-service'
import { SopLibrary } from './sop-library'
import '../po/po.css'
import '@/components/sop/sop.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('sop.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('SOP · Bluecore', canOpen)

export default async function SopPage({ searchParams }: { searchParams: Promise<{ sop?: string | string[] }> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const requested = (await searchParams).sop
  const sops = sopsForRole(session.role)
  const initialId = initialSopId(sops, typeof requested === 'string' ? requested : undefined)
  if (!initialId) notFound()
  const bundle = await sopBundle(session.role, sops.map(sop => sop.id))
  return (
    <WorkspaceShell session={session} activeHref="/sop" title="SOP">
      <SopLibrary bundle={bundle} initialId={initialId} manage={session.role === 'superadmin'} />
    </WorkspaceShell>
  )
}
