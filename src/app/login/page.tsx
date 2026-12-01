import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { currentSession } from '@/server/page-session'
import { LoginScreen } from './login-screen'
import './login.css'
import './login-steps.css'

export const metadata: Metadata = { title: 'Masuk · Bluecore' }

export default async function LoginPage() {
  const session = await currentSession()
  if (session && !session.mustChangePassword) redirect('/')
  return <LoginScreen passwordChangePending={session !== null} />
}
