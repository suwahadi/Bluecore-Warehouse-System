import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { loadSession, SESSION_COOKIE, type AuthContext } from './sessions'

export const currentSession = cache(async (): Promise<AuthContext | null> => loadSession((await cookies()).get(SESSION_COOKIE)?.value))

export const guardedMetadata = async (title: string, canOpen: (session: AuthContext) => boolean): Promise<Metadata> => {
  const session = await currentSession()
  if (session && !session.mustChangePassword && !canOpen(session)) notFound()
  return { title }
}
