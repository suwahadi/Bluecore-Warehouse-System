import type { AccountStatus } from '@/domain/account'
import { normalizeUsername, passwordProblem } from '@/domain/credentials'
import { normalizePhone } from '@/domain/phone'
import { roleNeedsProducer, type Role } from '@/domain/roles'
import { errorMessageOf, type apiSend } from '@/lib/api-client'
import type { ProducerView } from '@/server/services/producer-service'
import type { StationView } from '@/server/services/station-service'
import type { UserSummary } from '@/server/services/user-service'
import type { Actor } from './management-view'

export type AccountForm = {
  name: string
  username: string
  password: string
  email: string
  phone: string
  role: Role
  producerId: string | null
  stationId: string | null
  status: AccountStatus
  reason: string
  confirmPassword: string
}

export type SaveStep = { label: string; path: string; method: 'POST' | 'PATCH'; body: Record<string, unknown>; versioned: boolean }

export type SavePlan = { steps: SaveStep[]; needsReason: boolean; needsStepUp: boolean; problem: string | null }

export type SaveResult = { kind: 'saved'; user: UserSummary } | { kind: 'failed'; message: string; saved: string[]; user: UserSummary | null } | { kind: 'session-lost' }

const optional = (value: string): string | null => value.trim() || null

const sameEmail = (form: string, existing: string | null) => (optional(form)?.toLowerCase() ?? null) === existing

const samePhone = (form: string, existing: string | null) => {
  const value = optional(form)
  return value === null ? existing === null : (normalizePhone(value) ?? value) === existing
}

const producerFor = (role: Role, producerId: string | null) => (roleNeedsProducer(role) ? producerId : null)

const newAccountPlan = (form: AccountForm): SavePlan => ({
  steps: [
    {
      label: 'Akun',
      path: '/api/v1/users',
      method: 'POST',
      versioned: false,
      body: {
        name: form.name,
        username: form.username,
        password: form.password,
        role: form.role,
        producerId: producerFor(form.role, form.producerId),
        email: optional(form.email),
        phone: optional(form.phone),
        defaultStationId: form.role === 'staff' ? form.stationId : null,
        status: form.status,
      },
    },
  ],
  needsReason: false,
  needsStepUp: form.role === 'superadmin',
  problem: passwordProblem(form.password, form.username),
})

const profileChanges = (existing: UserSummary, form: AccountForm): Record<string, unknown> => ({
  ...(form.name.trim() !== existing.name ? { name: form.name } : {}),
  ...(normalizeUsername(form.username) !== existing.username ? { username: form.username } : {}),
  ...(sameEmail(form.email, existing.email) ? {} : { email: optional(form.email) }),
  ...(samePhone(form.phone, existing.phone) ? {} : { phone: optional(form.phone) }),
  ...(existing.role === 'staff' && form.role === 'staff' && form.stationId !== (existing.station?.id ?? null) ? { defaultStationId: form.stationId } : {}),
})

export const planAccountSave = (actorUserId: string, existing: UserSummary | null, form: AccountForm): SavePlan => {
  if (!existing) return newAccountPlan(form)
  const base = `/api/v1/users/${existing.id}`
  const steps: SaveStep[] = []
  const profile = profileChanges(existing, form)
  if (Object.keys(profile).length > 0) steps.push({ label: 'Data diri', path: base, method: 'PATCH', body: profile, versioned: true })
  const self = existing.id === actorUserId
  const producerId = producerFor(form.role, form.producerId)
  if (!self && (form.role !== existing.role || producerId !== producerFor(existing.role, existing.producer?.id ?? null))) {
    steps.push({ label: 'Perubahan peran', path: `${base}/role`, method: 'POST', body: { role: form.role, producerId, reason: form.reason }, versioned: true })
  }
  if (!self && form.status !== existing.status && form.status !== 'invited') {
    steps.push({ label: 'Perubahan status', path: `${base}/${form.status === 'active' ? 'activate' : 'deactivate'}`, method: 'POST', body: { reason: form.reason }, versioned: true })
  }
  if (!self && form.password) steps.push({ label: 'Password', path: `${base}/password`, method: 'POST', body: { password: form.password, reason: form.reason }, versioned: false })
  const privileged = steps.some(step => step.method === 'POST')
  return {
    steps,
    needsReason: privileged,
    needsStepUp: privileged && (existing.role === 'superadmin' || form.role === 'superadmin'),
    problem: !self && form.password ? passwordProblem(form.password, form.username) : null,
  }
}

export const statusOptions = (existing: AccountStatus | null): AccountStatus[] => {
  if (existing === null) return ['active', 'invited']
  return existing === 'invited' ? ['invited', 'active', 'inactive'] : ['active', 'inactive']
}

type RunOptions = { stepUpPassword: string | null; initialVersion: number | null; send: typeof apiSend }

export const runSaveSteps = async (steps: SaveStep[], options: RunOptions): Promise<SaveResult> => {
  if (steps.length === 0) return { kind: 'failed', message: 'Tidak ada data yang berubah.', saved: [], user: null }
  if (options.stepUpPassword !== null) {
    const confirmed = await options.send('/api/v1/auth/step-up', 'POST', { password: options.stepUpPassword })
    if (confirmed.status === 401) return { kind: 'session-lost' }
    if (!confirmed.ok) return { kind: 'failed', message: errorMessageOf(confirmed), saved: [], user: null }
  }
  let version = options.initialVersion
  let user: UserSummary | null = null
  const saved: string[] = []
  for (const step of steps) {
    const result = await options.send(step.path, step.method, step.versioned ? { ...step.body, version } : step.body)
    if (result.status === 401) return { kind: 'session-lost' }
    if (!result.ok) {
      const reason = errorMessageOf(result)
      const outcome = result.status === 0 ? `${step.label} belum pasti tersimpan karena koneksi terputus. Tutup dan buka lagi akun ini untuk melihat keadaan terbaru.` : `${step.label} ditolak: ${reason}`
      return { kind: 'failed', message: saved.length ? `${saved.join(', ')} tersimpan. ${outcome}` : reason, saved, user }
    }
    user = result.data.user as UserSummary
    version = user.version
    saved.push(step.label)
  }
  return { kind: 'saved', user: user as UserSummary }
}

export const accountFormFor = (actor: Actor, user: UserSummary | null, producers: ProducerView[], stations: StationView[], producerId: string | null = null): AccountForm => {
  if (user) {
    return {
      name: user.name,
      username: user.username,
      password: '',
      email: user.email ?? '',
      phone: user.phone ?? '',
      role: user.role,
      producerId: user.producer?.id ?? null,
      stationId: user.station?.id ?? null,
      status: user.status,
      reason: '',
      confirmPassword: '',
    }
  }
  const superadmin = actor.role === 'superadmin'
  const activeProducers = producers.filter(producer => producer.status === 'active')
  return {
    name: '',
    username: '',
    password: '',
    email: '',
    phone: '',
    role: superadmin ? 'admin' : 'staff',
    producerId: superadmin ? ((activeProducers.find(producer => producer.id === producerId) ?? activeProducers[0])?.id ?? null) : actor.producerId,
    stationId: superadmin ? null : (stations.find(station => station.status === 'active')?.id ?? null),
    status: 'active',
    reason: '',
    confirmPassword: '',
  }
}
