'use client'

import { LogOut } from 'lucide-react'
import { useSignOut } from './use-sign-out'

export function SidebarSignOut({ name, roleLabel, avatar }: { name: string; roleLabel: string; avatar: string }) {
  const { signOut, busy, error } = useSignOut()

  return (
    <button type="button" onClick={signOut} disabled={busy} className="sidebar-user" aria-label="Keluar atau ganti akun" title={error || undefined}>
      <div className="avatar mint">{avatar}</div>
      <span>
        {name}
        <small>{error ? 'Gagal keluar · Coba lagi' : `${roleLabel} · Keluar`}</small>
      </span>
      <LogOut size={17} aria-hidden="true" />
    </button>
  )
}
