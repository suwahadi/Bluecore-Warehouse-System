'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/workspace/toast'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import type { StationView } from '@/server/services/station-service'

type StationDialogProps = { station: StationView; onClose: () => void }

export function StationDialog({ station, onClose }: StationDialogProps) {
  const router = useRouter()
  const notify = useToast()
  const [name, setName] = useState(station.name)
  const [status, setStatus] = useState(station.status)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const changes = { ...(name.trim() !== station.name ? { name } : {}), ...(status !== station.status ? { status } : {}) }
    if (Object.keys(changes).length === 0) {
      onClose()
      return
    }
    setBusy(true)
    setError('')
    const result = await apiSend(`/api/v1/stations/${station.id}`, 'PATCH', { version: station.version, ...changes })
    if (result.status === 401) {
      router.replace('/login')
      return
    }
    if (result.ok) {
      notify('Konfigurasi stasiun disimpan.')
      onClose()
      router.refresh()
      return
    }
    setError(errorMessageOf(result))
    router.refresh()
    setBusy(false)
  }

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="op-modal">
        <DialogHeader>
          <DialogTitle>Konfigurasi stasiun</DialogTitle>
          <DialogDescription>Atur nama dan status stasiun packing.</DialogDescription>
        </DialogHeader>
        <form className="op-form" onSubmit={submit}>
          <label>
            ID stasiun
            <input value={station.code} readOnly />
          </label>
          <label>
            Nama stasiun
            <input autoFocus value={name} maxLength={40} onChange={event => setName(event.target.value)} />
          </label>
          <label>
            Status
            <select aria-label="Status" value={status} onChange={event => setStatus(event.target.value as 'active' | 'inactive')}>
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif / maintenance</option>
            </select>
          </label>
          {error && (
            <p role="alert" className="op-error-text">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            Simpan stasiun
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
