'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, X } from 'lucide-react'
import { manufacturerHint, producerCodeInput } from '@/domain/producer/directory'
import { apiSend } from '@/lib/api-client'
import { confirmAndSave } from '@/lib/confirm-save'
import { addProducerBody, addProducerProblem, type AddProducerForm as AddForm } from './add-producer'

type AddProducerFormProps = {
  username: string
  suggested: number | null
  manufacturers: Array<{ m: number; name: string }>
  onClose: () => void
  onSaved: () => void
}

export function AddProducerForm({ username, suggested, manufacturers, onClose, onSaved }: AddProducerFormProps) {
  const router = useRouter()
  const [form, setForm] = useState<AddForm>({ name: '', code: '', manufacturerNo: String(suggested ?? ''), labelName: '', note: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const update = (key: keyof AddForm, value: string) => setForm(current => ({ ...current, [key]: value }))
  const hint = manufacturerHint(form.manufacturerNo, manufacturers)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const problem = addProducerProblem(form)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError('')
    const result = await confirmAndSave(apiSend, form.password, '/api/v1/producers', addProducerBody(form), 'POST')
    if (result.kind === 'session-lost') {
      router.replace('/login')
      return
    }
    setBusy(false)
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) update('password', '')
      return
    }
    onSaved()
  }

  return (
    <form className="ob-lots po-create producer-form" noValidate autoComplete="off" onSubmit={event => void submit(event)}>
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden aria-hidden="true" tabIndex={-1} />
      <label>
        Nama produsen
        <input required autoFocus value={form.name} maxLength={80} autoComplete="off" placeholder="CV. Contoh Jaya" onChange={event => update('name', event.target.value)} />
      </label>
      <label>
        Kode PO (4 huruf)
        <input
          required
          value={form.code}
          maxLength={4}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="CNTG"
          onChange={event => update('code', producerCodeInput(event.target.value))}
        />
      </label>
      <label>
        Kode BN (M)
        <input
          required
          type="number"
          inputMode="numeric"
          min={1}
          max={99}
          value={form.manufacturerNo}
          aria-describedby={hint ? 'producer-m-hint' : undefined}
          onChange={event => update('manufacturerNo', event.target.value)}
        />
        {hint && <small id="producer-m-hint">{hint}</small>}
      </label>
      <label className="po-create-wide">
        Tulisan PRODUKSI OLEH di label (opsional)
        <input value={form.labelName} maxLength={60} autoComplete="off" placeholder="Kosong = nama produsen" onChange={event => update('labelName', event.target.value)} />
      </label>
      <label className="po-create-wide">
        Catatan perubahan
        <input required value={form.note} maxLength={200} autoComplete="off" placeholder="Mis. produsen baru untuk PO Desember" onChange={event => update('note', event.target.value)} />
      </label>
      <label>
        Password Anda
        <input required type="password" value={form.password} autoComplete="current-password" onChange={event => update('password', event.target.value)} />
      </label>
      {error && (
        <p role="alert" className="sa-error po-create-wide">
          {error}
        </p>
      )}
      <div className="ds-buttons po-create-wide">
        <button type="button" disabled={busy} onClick={onClose}>
          <X size={17} aria-hidden="true" />
          Batal
        </button>
        <button type="submit" className="is-primary" disabled={busy}>
          <Plus size={17} aria-hidden="true" />
          {busy ? 'Menyimpan…' : 'Simpan produsen'}
        </button>
      </div>
    </form>
  )
}
