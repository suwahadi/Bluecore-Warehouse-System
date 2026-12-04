import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { currentSession, guardedMetadata } from '@/server/page-session'
import type { AuthContext } from '@/server/sessions'
import { monitorSnapshot } from '@/server/services/overview-service'
import { MonitorView } from './monitor-view'
import './monitor.css'

const canOpen = (session: AuthContext): boolean => session.permissions.includes('monitor.view')

export const generateMetadata = (): Promise<Metadata> => guardedMetadata('Monitor · Bluecore', canOpen)

export default async function MonitorPage() {
  const session = await currentSession()
  if (!session || session.mustChangePassword) redirect('/login')
  if (!canOpen(session)) notFound()
  return <MonitorView initial={await monitorSnapshot(session)} />
}
