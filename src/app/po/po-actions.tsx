import Link from 'next/link'
import { Archive, FilePlus2, FileText, Upload } from 'lucide-react'

type PoActionsProps = { superadmin: boolean; producing: number; onRunning: () => void; onImport: () => void; onCreate: () => void }

export function PoActions({ superadmin, producing, onRunning, onImport, onCreate }: PoActionsProps) {
  return (
    <div className="po-actions">
      <div className="po-actions-small">
        <button type="button" className="po-action is-small" aria-haspopup="dialog" onClick={onRunning}>
          <FileText size={16} aria-hidden="true" />
          Sedang Diproduksi
          {producing > 0 && <span className="po-bubble">{producing}</span>}
        </button>
        <Link className="po-action is-small" href="/po/tersimpan">
          <Archive size={16} aria-hidden="true" />
          PO Tersimpan
        </Link>
      </div>
      {superadmin && (
        <button type="button" className="po-action is-large is-import" aria-haspopup="dialog" onClick={onImport}>
          <Upload size={18} aria-hidden="true" />
          Impor Master PO
        </button>
      )}
      {superadmin && (
        <button type="button" className="po-action is-large is-primary" aria-haspopup="dialog" onClick={onCreate}>
          <FilePlus2 size={18} aria-hidden="true" />
          Buat PO
        </button>
      )}
    </div>
  )
}
