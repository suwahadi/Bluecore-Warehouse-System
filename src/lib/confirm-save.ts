import { errorMessageOf, type ApiResult } from '@/lib/api-client'

type Send = (path: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', body?: unknown) => Promise<ApiResult>

export type ConfirmResult = { kind: 'saved'; data: any } | { kind: 'failed'; message: string; clearPassword: boolean } | { kind: 'session-lost' }

export const confirmAndSave = async (send: Send, password: string, path: string, body: unknown, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST'): Promise<ConfirmResult> => {
  if (!password) return { kind: 'failed', message: 'Isi password.', clearPassword: false }
  const confirmed = await send('/api/v1/auth/step-up', 'POST', { password })
  if (confirmed.status === 401) return { kind: 'session-lost' }
  if (!confirmed.ok) return { kind: 'failed', message: errorMessageOf(confirmed), clearPassword: true }
  const saved = await send(path, method, body)
  if (saved.status === 401) return { kind: 'session-lost' }
  if (saved.data?.error?.code === 'STEP_UP_REQUIRED') return { kind: 'failed', message: 'Konfirmasi password sudah tidak berlaku. Masukkan password lagi.', clearPassword: true }
  if (!saved.ok) return { kind: 'failed', message: errorMessageOf(saved), clearPassword: false }
  return { kind: 'saved', data: saved.data }
}
