'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/workspace/toast'
import { ACCOUNT_STATUS_LABEL, type AccountStatus } from '@/domain/account'
import type { Role } from '@/domain/roles'
import { apiSend } from '@/lib/api-client'
import { formatLastLogin } from '@/lib/format'
import type { ProducerView } from '@/server/services/producer-service'
import type { StationView } from '@/server/services/station-service'
import type { UserSummary } from '@/server/services/user-service'
import { planAccountSave, runSaveSteps, statusOptions, type AccountForm } from './account-save'
import type { Actor } from './management-view'

type AccountDialogProps = { actor: Actor; user: UserSummary | null; producers: ProducerView[]; stations: StationView[]; onClose: () => void }

const formFor = (actor: Actor, user: UserSummary | null, producers: ProducerView[], stations: StationView[]): AccountForm => {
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
  return {
    name: '',
    username: '',
    password: '',
    email: '',
    phone: '',
    role: superadmin ? 'admin' : 'staff',
    producerId: superadmin ? (producers.find(producer => producer.status === 'active')?.id ?? null) : actor.producerId,
    stationId: superadmin ? null : (stations.find(station => station.status === 'active')?.id ?? null),
    status: 'active',
    reason: '',
    confirmPassword: '',
  }
}

export function AccountDialog({ actor, user, producers, stations, onClose }: AccountDialogProps) {
  const router = useRouter()
  const notify = useToast()
  const [existing, setExisting] = useState(user)
  const [form, setForm] = useState(() => formFor(actor, user, producers, stations))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const superadmin = actor.role === 'superadmin'
  const self = existing?.id === actor.userId
  const plan = planAccountSave(actor.userId, existing, form)
  const update = <K extends keyof AccountForm>(key: K, value: AccountForm[K]) => setForm(current => ({ ...current, [key]: value }))
  const producerChoices = producers.filter(producer => producer.status === 'active' || producer.id === form.producerId)
  const stationChoices = stations.filter(station => station.status === 'active' || station.id === form.stationId)

  const changeRole = (role: Role) =>
    setForm(current => ({
      ...current,
      role,
      producerId: role === 'superadmin' ? null : (current.producerId ?? producerChoices[0]?.id ?? null),
      stationId: role === 'staff' ? current.stationId : null,
    }))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (plan.problem) {
      setError(plan.problem)
      return
    }
    if (plan.needsReason && form.reason.trim().length < 3) {
      setError('Alasan perubahan wajib diisi, minimal 3 karakter.')
      return
    }
    if (plan.needsStepUp && !form.confirmPassword) {
      setError('Masukkan password Anda untuk melanjutkan.')
      return
    }
    setBusy(true)
    setError('')
    const result = await runSaveSteps(plan.steps, { stepUpPassword: plan.needsStepUp ? form.confirmPassword : null, initialVersion: existing?.version ?? null, send: apiSend })
    if (result.kind === 'session-lost') {
      router.replace('/login')
      return
    }
    if (result.kind === 'saved') {
      notify(existing ? 'Perubahan akun disimpan.' : 'Akun ditambahkan.')
      onClose()
      router.refresh()
      return
    }
    setError(result.message)
    if (result.user) setExisting(result.user)
    router.refresh()
    setBusy(false)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="op-modal">
        <DialogHeader>
          <DialogTitle>{existing ? 'Edit akun' : superadmin ? 'Tambah admin atau superadmin' : 'Tambah staf'}</DialogTitle>
          <DialogDescription>{existing ? 'Atur nama, username, password, dan status.' : 'Isi nama, username, dan password awal.'}</DialogDescription>
          {existing && <p className="op-last-login">{formatLastLogin(existing.lastLoginAt)}</p>}
        </DialogHeader>
        <form className="op-form" onSubmit={submit}>
          <label>
            Nama lengkap
            <input autoFocus value={form.name} onChange={event => update('name', event.target.value)} placeholder="Nama anggota" />
          </label>
          {superadmin ? (
            <div className="op-form-columns">
              <label>
                Peran
                <select aria-label="Peran" value={form.role} disabled={self} onChange={event => changeRole(event.target.value as Role)}>
                  <option value="admin">Admin</option>
                  <option value="superadmin">Superadmin</option>
                </select>
              </label>
              {form.role === 'admin' && (
                <label>
                  Produsen
                  <select aria-label="Produsen" value={form.producerId ?? ''} onChange={event => update('producerId', event.target.value)}>
                    {producerChoices.map(producer => (
                      <option key={producer.id} value={producer.id}>
                        {producer.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          ) : (
            <label>
              Produsen
              <input className="op-auto-field" value={actor.producerName ?? ''} readOnly aria-readonly="true" tabIndex={-1} />
            </label>
          )}
          <label>
            Username
            <input
              value={form.username}
              onChange={event => update('username', event.target.value)}
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              placeholder="mis. staf.cantiga2"
            />
          </label>
          <label>
            Password {existing && <small>{self ? '(password sendiri tidak diubah di sini)' : '(kosongkan bila tidak diganti)'}</small>}
            <input
              type="password"
              autoComplete="new-password"
              value={form.password}
              disabled={self}
              onChange={event => update('password', event.target.value)}
              placeholder="Minimal 8 karakter"
            />
          </label>
          <label>
            Email <small>(opsional)</small>
            <input type="email" value={form.email} onChange={event => update('email', event.target.value)} placeholder="nama@perusahaan.com" />
          </label>
          <label>
            Nomor HP <small>(opsional)</small>
            <input type="tel" inputMode="tel" autoComplete="off" value={form.phone} onChange={event => update('phone', event.target.value)} placeholder="08xxxxxxxxxx" />
          </label>
          <div className="op-form-columns">
            <label>
              {superadmin ? 'Stasiun (diatur admin)' : 'Stasiun'}
              <select
                aria-label="Stasiun"
                disabled={superadmin || form.role !== 'staff'}
                value={form.stationId ?? ''}
                onChange={event => update('stationId', event.target.value || null)}
              >
                <option value="">—</option>
                {superadmin && existing?.station && <option value={existing.station.id}>{existing.station.code}</option>}
                {stationChoices.map(station => (
                  <option key={station.id} value={station.id}>
                    {station.code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select aria-label="Status" value={form.status} disabled={self} onChange={event => update('status', event.target.value as AccountStatus)}>
                {statusOptions(existing?.status ?? null).map(status => (
                  <option key={status} value={status}>
                    {ACCOUNT_STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {plan.needsReason && (
            <label>
              Alasan perubahan
              <input value={form.reason} maxLength={200} autoComplete="off" onChange={event => update('reason', event.target.value)} placeholder="Alasan perubahan" />
            </label>
          )}
          {plan.needsStepUp && (
            <label>
              Password Anda
              <input type="password" autoComplete="current-password" value={form.confirmPassword} onChange={event => update('confirmPassword', event.target.value)} />
            </label>
          )}
          {error && (
            <p role="alert" className="op-error-text">
              {error}
            </p>
          )}
          <div className="op-modal-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={busy}>
              {existing ? 'Simpan perubahan' : 'Buat akun'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
