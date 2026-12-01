import assert from 'node:assert/strict'
import type { Role } from '@/domain/roles'
import { POST as loginRoute } from '@/app/api/v1/auth/login/route'
import { POST as stepUpRoute } from '@/app/api/v1/auth/step-up/route'
import { call, createAccount, sessionTokenFrom, TEST_PASSWORD } from './harness'

export const login = async (username: string, password = TEST_PASSWORD): Promise<string> => {
  const response = await call(loginRoute, { method: 'POST', body: { username, password } })
  assert.equal(response.status, 200, `login ${username} gagal: ${await response.clone().text()}`)
  return sessionTokenFrom(response)
}

export const signedIn = async (role: Role, name: string, producerId: string | null = null) => {
  const account = await createAccount(role, name, { producerId })
  return { ...account, cookie: await login(account.username) }
}

export const confirmStepUp = async (cookie: string, password = TEST_PASSWORD) => call(stepUpRoute, { method: 'POST', cookie, body: { password } })

export const superadminWithStepUp = async (name: string) => {
  const superadmin = await signedIn('superadmin', name)
  const response = await confirmStepUp(superadmin.cookie)
  assert.equal(response.status, 200, await response.clone().text())
  return superadmin
}
