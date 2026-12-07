import type { ReactNode } from 'react'
import Link from 'next/link'
import { FilePlus2 } from 'lucide-react'
import { cookies } from 'next/headers'
import { Logo } from '@/components/logo'
import { SopPageButton } from '@/components/sop/sop-page-button'
import { ROLE_LABEL } from '@/domain/roles'
import { sopsForPage } from '@/domain/sop/catalog'
import { initials } from '@/lib/format'
import { THEME_COOKIE, parseTheme } from '@/lib/theme'
import type { AuthContext } from '@/server/sessions'
import { sopBundle } from '@/server/services/sop-service'
import { navFor } from './nav'
import { SidebarLegend } from './sidebar-legend'
import { SidebarSignOut } from './sidebar-sign-out'
import { StyleNonce } from './style-nonce'
import { ThemeToggle } from './theme-toggle'
import { ToastProvider } from './toast'
import './workspace.css'
import './components.css'
import './components-adjust.css'
import './sidebar-po.css'
import '@/components/sop/sop.css'

const MENU_BUTTON_CLASS =
  'peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left ring-sidebar-ring outline-hidden transition-[width,height,padding] group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! focus-visible:ring-2 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground data-[state=open]:hover:bg-sidebar-accent data-[state=open]:hover:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground h-8 text-sm'

type WorkspaceShellProps = { session: AuthContext; activeHref: string; title: string; children: ReactNode }

export async function WorkspaceShell({ session, activeHref, title, children }: WorkspaceShellProps) {
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)
  const avatar = initials(session.name) || 'BC'
  const sop = await sopBundle(session.role, sopsForPage(session.role, activeHref).map(item => item.id))
  return (
    <div data-slot="sidebar-wrapper" className="group/sidebar-wrapper flex min-h-svh w-full has-data-[variant=inset]:bg-sidebar">
      <div className="workspace-shell">
        <div data-slot="sidebar" className="flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground app-sidebar">
          <div data-slot="sidebar-header" data-sidebar="header" className="flex flex-col gap-2 p-2">
            <Link href="/" aria-label="Beranda Packing System Bluecore">
              <Logo light label={session.role === 'superadmin' ? 'SUPERADMIN' : session.producer?.name} />
            </Link>
          </div>
          <div data-slot="sidebar-content" data-sidebar="content" className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto group-data-[collapsible=icon]:overflow-hidden">
            {navFor(session.role, session.permissions).map((group, index) => (
              <div className="nav-group" key={group.caption}>
                <div className={`nav-caption ${index > 0 ? 'management-caption' : ''}`}>{group.caption}</div>
                <ul data-slot="sidebar-menu" data-sidebar="menu" className="flex w-full min-w-0 flex-col gap-1">
                  {group.items.map(item => {
                    const active = item.href === activeHref
                    return (
                      <li data-slot="sidebar-menu-item" data-sidebar="menu-item" className={`group/menu-item relative${item.tone === 'po' ? ' nav-po' : ''}`} key={item.href}>
                        <Link
                          href={item.href}
                          aria-label={item.label}
                          aria-current={active ? 'page' : undefined}
                          data-slot="sidebar-menu-button"
                          data-sidebar="menu-button"
                          data-size="default"
                          data-active={active}
                          className={MENU_BUTTON_CLASS}
                        >
                          <item.icon size={19} />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
            <SidebarLegend />
          </div>
          <div data-slot="sidebar-footer" data-sidebar="footer" className="flex flex-col gap-2 p-2">
            {session.permissions.includes('purchase.manage') && (
              <Link href="/po?buat=1" className="sidebar-create-po">
                <FilePlus2 size={18} aria-hidden="true" />
                Buat PO
              </Link>
            )}
            <SidebarSignOut name={session.name} roleLabel={ROLE_LABEL[session.role]} avatar={avatar} />
          </div>
        </div>
        <div className="workspace-main">
          <header className="app-topbar">
            <span className="sr-only">{title}</span>
            <div className="topbar-spacer" />
            <div className="topbar-actions">
              <SopPageButton bundle={sop} />
              <ThemeToggle initialTheme={theme} />
              <div className="topbar-divider" />
              <span className="avatar" aria-label={session.name}>
                {avatar}
              </span>
            </div>
          </header>
          <main className="page-content">
            <ToastProvider>{children}</ToastProvider>
          </main>
        </div>
      </div>
      <StyleNonce />
    </div>
  )
}
