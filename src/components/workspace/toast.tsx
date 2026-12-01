'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

const TOAST_DURATION_MS = 4200

const ToastContext = createContext<(message: string) => void>(() => undefined)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), TOAST_DURATION_MS)
    return () => clearTimeout(timer)
  }, [message])

  const notify = useCallback((next: string) => setMessage(next), [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {message && (
        <div className="app-toast" role="status">
          <span className="toast-check">✓</span>
          {message}
          <button type="button" aria-label="Tutup notifikasi" onClick={() => setMessage('')}>
            ×
          </button>
        </div>
      )}
    </ToastContext.Provider>
  )
}

export const useToast = (): ((message: string) => void) => useContext(ToastContext)
