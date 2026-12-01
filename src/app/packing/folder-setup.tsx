'use client'

import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import type { RecordingFolder } from './folder'

type FolderSetupProps = { supported: boolean; folder: RecordingFolder | null; granted: boolean; onChoose: (name: string) => void; onAllow: () => void }

export function FolderSetup({ supported, folder, granted, onChoose, onAllow }: FolderSetupProps) {
  const [name, setName] = useState(folder?.device.name ?? '')
  const [changing, setChanging] = useState(false)
  if (!supported) {
    return (
      <section className="pk-folder is-error" aria-label="Folder rekaman">
        <strong>Packing butuh Chrome atau Edge untuk menyimpan rekaman ke folder PC.</strong>
      </section>
    )
  }
  if (folder && granted && !changing) {
    return (
      <section className="pk-folder" aria-label="Folder rekaman">
        <FolderOpen size={18} aria-hidden="true" />
        <span>
          Folder rekaman: <b>{folder.handle.name}</b> · {folder.device.name}
        </span>
        <button type="button" onClick={() => setChanging(true)}>
          Ganti folder
        </button>
      </section>
    )
  }
  if (folder && !changing) {
    return (
      <section className="pk-folder is-error" aria-label="Folder rekaman">
        <span>Izin folder rekaman perlu diberikan lagi.</span>
        <button type="button" onClick={onAllow}>
          Izinkan folder rekaman
        </button>
      </section>
    )
  }
  return (
    <form
      className="pk-folder is-error"
      aria-label="Folder rekaman"
      data-manual-entry
      onSubmit={event => {
        event.preventDefault()
        if (name.trim().length >= 3) onChoose(name)
      }}
    >
      <label>
        Nama PC
        <input value={name} maxLength={60} placeholder="mis. PC Packing Depan" autoComplete="off" onChange={event => setName(event.target.value)} />
      </label>
      <button type="submit" disabled={name.trim().length < 3}>
        <FolderOpen size={17} aria-hidden="true" />
        Atur folder rekaman
      </button>
    </form>
  )
}
