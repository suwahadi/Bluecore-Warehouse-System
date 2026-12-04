import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import { THEME_COOKIE, parseTheme } from '@/lib/theme'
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
  return (
    <html lang="id" data-theme={theme} data-scroll-behavior="smooth">
      <body>{children}</body>
    </html>
  )
}
