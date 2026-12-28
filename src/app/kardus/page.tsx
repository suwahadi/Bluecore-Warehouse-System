import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { WorkspaceShell } from '@/components/workspace/workspace-shell'
import type { CartonFilter } from '@/domain/po/carton-filter'
import { cartonListQuery } from '@/server/api-schemas'
import { currentSession, guardedMetadata } from '@/server/page-session'
import { listCartons } from '@/server/services/carton-list-service'
import type { AuthContext } from '@/server/sessions'
import { CartonListView } from './carton-list-view'
import '../data/data.css'
import '../po/po.css'
import './kardus.css'

type Params = Record<string, string | string[] | undefined>

const canOpen = (session: AuthContext): boolean => session.permissions.includes('purchase.read')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('List Kardus · Bluecore', canOpen)

const first = (value: string | string[] | undefined): string | undefined => (Array.isArray(value) ? value[0] : value) || undefined

const filterFrom = (params: Params): CartonFilter => {
  const field = <K extends keyof CartonFilter>(key: K): CartonFilter[K] | undefined => {
    const parsed = cartonListQuery.shape[key].safeParse(first(params[key]))
    return parsed.success ? (parsed.data as CartonFilter[K]) : undefined
  }
  return { cari: field('cari'), produsen: field('produsen'), po: field('po'), status: field('status'), berat: field('berat') }
}

export default async function CartonsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  const filter = filterFrom(await searchParams)
  return (
    <WorkspaceShell session={session} activeHref="/kardus" title="List Kardus">
      <CartonListView page={await listCartons(session, filter)} filter={filter} role={session.role} userId={session.userId} />
    </WorkspaceShell>
  )
}
