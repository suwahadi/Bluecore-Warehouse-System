'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Role } from '@/domain/roles'
import { senderName, type Recipient } from '@/domain/shipping/sheet'
import { apiGet, apiSend, errorMessageOf } from '@/lib/api-client'
import { createLatestGate } from '@/lib/latest-gate'
import { confirmAndSave } from '@/lib/confirm-save'
import type { RecipientView, SenderView } from '@/server/services/shipping-contact-service'

const recipientLabel = (recipient: Recipient | null): string => (recipient ? `Penerima: ${recipient.name}${recipient.contact ? ` (${recipient.contact})` : ''}` : 'Atur penerima')

const recipientLine = (recipient: Recipient | null): string =>
  recipient ? `Penerima: ${recipient.name}${recipient.contact ? ` (${recipient.contact})` : ''}, diatur Superadmin.` : 'Penerima: belum diatur Superadmin.'

type ContactSummaryProps = {
  role: Role
  sender: SenderView | null
  recipient: Recipient | null
  picker?: ReactNode
  onEditSender?: () => void
  onEditRecipient?: () => void
}

export function ContactSummary({ role, sender, recipient, picker, onEditSender, onEditRecipient }: ContactSummaryProps) {
  const admin = role === 'admin' && sender !== null
  return (
    <>
      {admin ? (
        <p className="ds-hint">
          Pengirim: <b>{senderName(sender.contact, sender.producer.labelName, sender.producer.name)}</b>
          {` · ${sender.contact.address || 'alamat belum diisi'} · ${sender.contact.phone || 'telp belum diisi'}. ${recipientLine(recipient)}`}
        </p>
      ) : (
        <p className="ds-hint">Kotak DARI (produsen) dan KEPADA (penerima) di form Surat Jalan SOP. Surat jalan baru bisa dicetak bila alamat dan telp produsen sudah diisi.</p>
      )}
      <div className="ds-buttons">
        {picker}
        {admin && (
          <button type="button" onClick={onEditSender}>
            Ubah data pengirim
          </button>
        )}
        {role === 'superadmin' && (
          <button type="button" onClick={onEditRecipient}>
            {recipientLabel(recipient)}
          </button>
        )}
      </div>
    </>
  )
}

type Values = { name: string; contact: string; address: string; phone: string }

type EditTarget = { kind: 'sender'; producerId: string; producerName: string; version: number; values: Values } | { kind: 'recipient'; version: number; values: Values }

const senderTarget = (view: SenderView): EditTarget => ({
  kind: 'sender',
  producerId: view.producer.id,
  producerName: view.producer.name,
  version: view.version,
  values: { name: view.contact.name ?? '', contact: '', address: view.contact.address ?? '', phone: view.contact.phone ?? '' },
})

type ContactFormProps = { target: EditTarget; username: string; onClose: () => void; onSaved: (message: string) => void; onSessionLost: () => void }

export function ContactForm({ target, username, onClose, onSaved, onSessionLost }: ContactFormProps) {
  const [values, setValues] = useState(target.values)
  const [note, setNote] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = (key: keyof Values) => ({ value: values[key], autoComplete: 'off', onChange: (event: { target: { value: string } }) => setValues(current => ({ ...current, [key]: event.target.value })) })

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const base = { version: target.version, name: values.name, address: values.address, phone: values.phone, note }
    const result =
      target.kind === 'sender'
        ? await confirmAndSave(apiSend, password, `/api/v1/producers/${target.producerId}/shipping-contact`, base, 'PUT')
        : await confirmAndSave(apiSend, password, '/api/v1/shipping/recipient', { ...base, contact: values.contact }, 'PUT')
    setBusy(false)
    if (result.kind === 'session-lost') return onSessionLost()
    if (result.kind === 'failed') {
      setError(result.message)
      if (result.clearPassword) setPassword('')
      return
    }
    onSaved(target.kind === 'sender' ? `Data pengirim ${target.producerName} tersimpan.` : 'Data penerima surat jalan tersimpan.')
  }

  return (
    <form className="ob-lots po-create" noValidate autoComplete="off" onSubmit={event => void submit(event)}>
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden aria-hidden="true" tabIndex={-1} />
      <p className="po-create-wide">
        <b>{target.kind === 'sender' ? `Pengirim (DARI): ${target.producerName}` : 'Penerima (KEPADA)'}</b>
      </p>
      <label className="po-create-wide">
        Nama di surat jalan
        <input {...field('name')} maxLength={80} />
      </label>
      {target.kind === 'recipient' && (
        <label className="po-create-wide">
          Kontak
          <input {...field('contact')} maxLength={80} />
        </label>
      )}
      <label className="po-create-wide">
        Alamat
        <input {...field('address')} maxLength={200} />
      </label>
      <label>
        Telp
        <input {...field('phone')} maxLength={40} inputMode="tel" />
      </label>
      <label className="po-create-wide">
        Catatan perubahan
        <input required value={note} maxLength={200} autoComplete="off" onChange={event => setNote(event.target.value)} />
      </label>
      <label>
        Password Anda
        <input required type="password" value={password} autoComplete="current-password" onChange={event => setPassword(event.target.value)} />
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
          {busy ? 'Menyimpan…' : 'Simpan'}
        </button>
      </div>
    </form>
  )
}

type ContactPanelProps = {
  role: Role
  username: string
  sender: SenderView | null
  recipient: RecipientView
  producers: Array<{ id: string; name: string }>
  onSaved: (message: string) => void
  onSessionLost: () => void
}

export function ContactPanel({ role, username, sender, recipient, producers, onSaved, onSessionLost }: ContactPanelProps) {
  const [target, setTarget] = useState<EditTarget | null>(null)
  const [picked, setPicked] = useState('')
  const [error, setError] = useState('')
  const [pickGate] = useState(createLatestGate)

  const pickProducer = async (id: string) => {
    const isLatest = pickGate.begin()
    setPicked(id)
    setTarget(null)
    setError('')
    if (!id) return
    const result = await apiGet(`/api/v1/producers/${id}/shipping-contact`)
    if (!isLatest()) return
    if (result.status === 401) return onSessionLost()
    if (!result.ok) return setError(errorMessageOf(result))
    setTarget(senderTarget(result.data.sender))
  }

  const picker =
    role === 'superadmin' ? (
      <label className="ob-inline">
        Produsen
        <select aria-label="Pilih produsen untuk data surat jalan" value={picked} onChange={event => void pickProducer(event.target.value)}>
          <option value="">Pilih produsen</option>
          {producers.map(producer => (
            <option key={producer.id} value={producer.id}>
              {producer.name}
            </option>
          ))}
        </select>
      </label>
    ) : undefined

  const close = () => {
    pickGate.cancel()
    setTarget(null)
    setPicked('')
  }

  return (
    <section id="data-pengirim" className="sop-panel ob-panel" aria-labelledby="sj-data-judul">
      <header>
        <h2 id="sj-data-judul">Data surat jalan</h2>
      </header>
      <ContactSummary
        role={role}
        sender={sender}
        recipient={recipient.recipient}
        picker={picker}
        onEditSender={() => {
          if (!sender) return
          pickGate.cancel()
          setTarget(senderTarget(sender))
        }}
        onEditRecipient={() => {
          pickGate.cancel()
          setPicked('')
          setTarget({ kind: 'recipient', version: recipient.version, values: recipient.recipient ?? { name: '', contact: '', address: '', phone: '' } })
        }}
      />
      {error && (
        <p role="alert" className="sa-error">
          {error}
        </p>
      )}
      {target && (
        <ContactForm
          key={target.kind === 'sender' ? target.producerId : 'penerima'}
          target={target}
          username={username}
          onClose={close}
          onSaved={message => {
            close()
            onSaved(message)
          }}
          onSessionLost={onSessionLost}
        />
      )}
    </section>
  )
}
