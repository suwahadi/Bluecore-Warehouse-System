'use client'

import { useState } from 'react'
import { apiSend } from '@/lib/api-client'

export function useSignOut() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const signOut = async () => {
    setBusy(true)
    setError('')
    const result = await apiSend('/api/v1/auth/logout', 'POST')
    if (result.ok || result.status === 401) {
      window.location.replace('/login')
      return
    }
    setError(result.status === 0 ? 'Server belum bisa dihubungi. Coba lagi.' : 'Gagal keluar. Coba lagi.')
    setBusy(false)
  }

  return { signOut, busy, error }
}
