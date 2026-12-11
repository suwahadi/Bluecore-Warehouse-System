import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import { THEME_COOKIE, parseTheme } from '@/lib/theme'
import { currentSession } from '@/server/page-session'
import { RecordingUploadProvider } from './packing/recording-uploads'
import { canQueueUploads } from './packing/upload-queue'
import './globals.css'
import './home.css'
import '../components/brand.css'

export const metadata: Metadata = {
  title: 'Bluecore Packing Workspace',
  description: 'Ruang kerja gudang dan packing Bluecore.',
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  await connection()
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)
  const session = await currentSession()
  return (
    <html lang="id" data-theme={theme} data-scroll-behavior="smooth">
      <body>
        <RecordingUploadProvider enabled={canQueueUploads(session)}>{children}</RecordingUploadProvider>
      </body>
    </html>
  )
}
