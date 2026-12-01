'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/workspace/toast'
import { apiSend, errorMessageOf } from '@/lib/api-client'
import type { ProducerView } from '@/server/services/producer-service'
import { numberOrNull, producerChanges, type ProducerForm } from './producer-form'

type ProducerDialogProps = { producer: ProducerView | null; onClose: () => void }

export function ProducerDialog({ producer, onClose }: ProducerDialogProps) {
  const router = useRouter()
  const notify = useToast()
  const [form, setForm] = useState<ProducerForm>({
    code: producer?.code ?? '',
    name: producer?.name ?? '',
    manufacturerNo: producer?.manufacturerNo?.toString() ?? '',
    labelName: producer?.labelName ?? '',
    status: producer?.status ?? 'active',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = <K extends keyof ProducerForm>(key: K, value: ProducerForm[K]) => setForm(current => ({ ...current, [key]: value }))
  const deactivating = producer?.status === 'active' && form.status === 'inactive'
  const codeLocked = producer?.hasPurchaseOrders ?? false

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const changes = producer ? producerChanges(producer, form) : null
    if (changes && Object.keys(changes).length === 0) {
      setError('Tidak ada data yang berubah.')
      return
    }
    setBusy(true)
    setError('')
    const result = producer
      ? await apiSend(`/api/v1/producers/${producer.id}`, 'PATCH', { version: producer.version, ...changes })
      : await apiSend('/api/v1/producers', 'POST', {
          code: form.code,
          name: form.name,
          manufacturerNo: numberOrNull(form.manufacturerNo),
          labelName: form.labelName.trim() || null,
        })
    if (result.status === 401) {
      router.replace('/login')
      return
    }
    if (result.ok) {
      notify(producer ? 'Perubahan produsen disimpan.' : 'Produsen ditambahkan.')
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
          <DialogTitle>{producer ? 'Edit produsen' : 'Tambah produsen'}</DialogTitle>
          <DialogDescription>Kode 4 huruf dipakai di nomor PO dan kode kardus.</DialogDescription>
        </DialogHeader>
        <form className="op-form" onSubmit={submit}>
          <div className="op-form-columns">
            <label>
              Kode
              {codeLocked ? (
                <>
                  <input className="op-auto-field" value={form.code} readOnly aria-readonly="true" aria-describedby="producer-code-locked" tabIndex={-1} />
                  <small id="producer-code-locked">Sudah dipakai di nomor PO dan kode kardus, jadi tidak bisa diubah.</small>
                </>
              ) : (
                <input
                  autoFocus={!producer}
                  value={form.code}
                  maxLength={4}
                  autoCapitalize="characters"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={event => update('code', event.target.value)}
                  placeholder="CNTG"
                />
              )}
            </label>
            <label>
              Nomor manufacturer <small>(opsional)</small>
              <input type="number" inputMode="numeric" min={1} max={99} value={form.manufacturerNo} onChange={event => update('manufacturerNo', event.target.value)} placeholder="2" />
            </label>
          </div>
          <label>
            Nama produsen
            <input autoFocus={!!producer} value={form.name} maxLength={80} onChange={event => update('name', event.target.value)} placeholder="Nama produsen" />
          </label>
          <label>
            Nama di label <small>(opsional)</small>
            <input value={form.labelName} maxLength={60} onChange={event => update('labelName', event.target.value)} placeholder={form.name.trim().toUpperCase() || 'CV. NAMA PRODUSEN'} />
          </label>
          {producer && (
            <label>
              Status
              <select aria-label="Status" value={form.status} onChange={event => update('status', event.target.value as 'active' | 'inactive')}>
                <option value="active">Aktif</option>
                <option value="inactive">Nonaktif</option>
              </select>
            </label>
          )}
          {deactivating && (
            <p role="status" className="op-error-text">
              Semua Admin dan Staf {producer?.name} tidak bisa masuk dan sesinya dicabut.
            </p>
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
              {producer ? 'Simpan perubahan' : 'Tambah produsen'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
