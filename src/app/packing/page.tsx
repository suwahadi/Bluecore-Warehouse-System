import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { StationPage } from './station-page'

const canOpen = (session: AuthContext): boolean => session.role !== 'superadmin'

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Packing · Bluecore', canOpen)

export default async function PackingPage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  if (session.role === 'admin') redirect('/station')
  return <StationPage session={session} />
}
