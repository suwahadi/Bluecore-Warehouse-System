import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { StationPage } from '../packing/station-page'

const canOpen = (session: AuthContext): boolean => session.role !== 'superadmin'

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Packing · Bluecore', canOpen)

export default async function StationRoutePage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  if (session.role === 'staff') redirect('/packing')
  return <StationPage session={session} />
}
