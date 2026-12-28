'use client'

import { useEffect, useRef, useState, type DragEvent } from 'react'
import { FileUp, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useImportFlow, type AppliedImport } from '../data/import-flow'

export const importedMessage = ({ added, changed }: { added: number; changed: number }): string => `${added.toLocaleString('id-ID')} PO ditambahkan${changed > 0 ? `, ${changed.toLocaleString('id-ID')} PO diganti` : ''}`

type ImportPickerProps = { busy: boolean; error: string; onFiles: (files: FileList | null) => void }

export function ImportPicker({ busy, error, onFiles }: ImportPickerProps) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setOver(false)
    onFiles(event.dataTransfer.files)
  }
  return (
    <>
      <div
        className={`po-drop${over ? ' is-over' : ''}`}
        onDragOver={event => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <strong>Tarik file Master PO ke sini</strong>
        <span>atau</span>
        <button type="button" className="po-action is-primary" disabled={busy} onClick={() => input.current?.click()}>
          <FileUp size={18} aria-hidden="true" />
          {busy ? 'Membaca file…' : 'Pilih file'}
        </button>
        <span>.xlsx, .xlsm, atau .csv. Harga tidak dibaca.</span>
        <input
          ref={input}
          hidden
          aria-label="File Master PO"
          accept=".xlsx,.xlsm,.csv"
          type="file"
          onChange={event => {
            onFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </div>
      {error && (
        <p role="alert" className="op-error-text">
          {error}
        </p>
      )}
    </>
  )
}

const keepPage = (event: Event): void => event.preventDefault()

type ImportDialogProps = { onClose: () => void; onImported: (applied: AppliedImport) => void }

export function ImportDialog({ onClose, onImported }: ImportDialogProps) {
  const flow = useImportFlow({ source: 'po', onDone: onImported })

  useEffect(() => {
    window.addEventListener('dragover', keepPage)
    window.addEventListener('drop', keepPage)
    return () => {
      window.removeEventListener('dragover', keepPage)
      window.removeEventListener('drop', keepPage)
    }
  }, [])

  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog" showCloseButton={false} aria-describedby={undefined} onInteractOutside={event => event.preventDefault()}>
        <DialogHeader className="ds-head">
          <DialogTitle>Impor Master PO</DialogTitle>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={20} aria-hidden="true" />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">{flow.panel ?? <ImportPicker busy={flow.busy} error={flow.error} onFiles={flow.readFiles} />}</div>
      </DialogContent>
    </Dialog>
  )
}
