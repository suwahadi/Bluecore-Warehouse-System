'use client'

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download } from 'lucide-react'
import { useDismiss } from '@/components/workspace/use-dismiss'
import { apiDownload, errorMessageOf } from '@/lib/api-client'
import { saveFile } from '@/lib/save-file'

const count = (value: number): string => value.toLocaleString('id-ID')

type ExportOptionsProps = { shown: number; total: number; busy: boolean; onExport: (everything: boolean) => void }

export function ExportOptions({ shown, total, busy, onExport }: ExportOptionsProps) {
  return (
    <>
      <button type="button" disabled={busy || shown === 0} onClick={() => onExport(false)}>
        {`Sesuai tampilan (${count(shown)} PO)`}
      </button>
      <button type="button" disabled={busy || total === 0} onClick={() => onExport(true)}>
        {`Ekspor semua (${count(total)} PO)`}
      </button>
      <p>Berkas .xlsx, tanpa harga. Bisa diimpor balik lewat Impor Master PO.</p>
    </>
  )
}

export function ExportMenu({ ids, total }: { ids: string[]; total: number }) {
  const router = useRouter()
  const root = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useDismiss(
    open,
    root,
    useCallback(() => setOpen(false), []),
  )

  const run = async (everything: boolean) => {
    setBusy(true)
    setError('')
    const result = await apiDownload('/api/v1/purchase-orders/export', { ids: everything ? null : ids })
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return setError(errorMessageOf(result))
    saveFile(result.file.name, result.file.blob)
    setOpen(false)
  }

  return (
    <div className="po-export" ref={root}>
      <button type="button" className="picking-expand" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(value => !value)}>
        <Download size={16} aria-hidden="true" />
        <span>{busy ? 'Menyiapkan…' : 'Ekspor Master PO'}</span>
      </button>
      {open && (
        <div className="po-export-menu" role="group" aria-label="Ekspor Master PO">
          <ExportOptions shown={ids.length} total={total} busy={busy} onExport={everything => void run(everything)} />
          {error && (
            <p role="alert" className="op-error-text">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
