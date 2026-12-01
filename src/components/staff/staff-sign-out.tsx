'use client'

import { LogOut } from 'lucide-react'
import { useSignOut } from '@/components/workspace/use-sign-out'

export function StaffSignOut({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { signOut, busy, error } = useSignOut()
  return (
    <>
      <button type="button" className={className} disabled={busy} aria-label={compact ? 'Ganti staf' : undefined} onClick={() => void signOut()}>
        <LogOut size={compact ? 17 : 19} />
        {compact ? <span>Ganti staf</span> : 'Ganti staf'}
      </button>
      {error && (
        <p role="alert" className="op-error-text">
          {error}
        </p>
      )}
    </>
  )
}
