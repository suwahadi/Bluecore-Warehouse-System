import type { ReactNode } from 'react'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { House, PackageCheck } from 'lucide-react'
import { Logo } from '@/components/logo'
import { SidebarLegend } from '@/components/workspace/sidebar-legend'
import { ThemeToggle } from '@/components/workspace/theme-toggle'
import { initials } from '@/lib/format'
import { THEME_COOKIE, parseTheme } from '@/lib/theme'
import type { AuthContext } from '@/server/sessions'
import { StaffSignOut } from './staff-sign-out'
import '@/components/workspace/components.css'
import '@/components/workspace/sidebar-po.css'
import './staff-shell.css'

const STAFF_NAV = [
  { href: '/', label: 'Beranda', icon: House },
  { href: '/packing', label: 'Packing', icon: PackageCheck },
]

export async function StaffShell({ session, activeHref, children }: { session: AuthContext; activeHref: string; children: ReactNode }) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)
  const producer = session.producer?.name ?? ''
  const active = STAFF_NAV.find(item => item.href === activeHref)
  return (
    <div className="staff-shell">
      <a className="staff-skip" href="#staff-content">
        Langsung ke isi
      </a>
      <aside className="staff-sidebar">
        <Link className="staff-brand-link" href="/" aria-label="Bluecore Staf, Beranda">
          <Logo light label={producer || undefined} />
        </Link>
        <p className="staff-nav-title">RUANG KERJA</p>
        <nav aria-label="Navigasi staf">
          {STAFF_NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={href === activeHref ? 'is-active' : ''} aria-current={href === activeHref ? 'page' : undefined}>
              <Icon size={21} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <SidebarLegend />
        <div className="staff-sidebar-bottom">
          <div className="staff-profile">
            <span className="staff-avatar">{initials(session.name)}</span>
            <div>
              <strong>{session.name}</strong>
              <small>{`Staf · ${session.stationCode ?? 'tanpa stasiun'}`}</small>
            </div>
          </div>
          <StaffSignOut />
        </div>
      </aside>
      <div className="staff-main">
        <header className="staff-topbar">
          <div>
            <span>{producer || 'Ruang kerja staf'}</span>
            <span className="staff-topbar-divider">/</span>
            <strong>{active?.label ?? 'Halaman'}</strong>
          </div>
          <div className="staff-header-tools">
            <ThemeToggle initialTheme={theme} />
            <StaffSignOut className="staff-mobile-signout" compact />
          </div>
        </header>
        <div id="staff-content" className="staff-content">
          {children}
        </div>
      </div>
    </div>
  )
}
