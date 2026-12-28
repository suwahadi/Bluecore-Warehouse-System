import { Info } from 'lucide-react'
import { formatDateTime } from '@/lib/format'
import type { SystemNote } from '@/server/services/system-notes-service'

export function SystemNotes({ notes }: { notes: SystemNote[] }) {
  if (notes.length === 0) return null
  return (
    <section className="sa-notes" aria-labelledby="catatan-sistem">
      <h2 id="catatan-sistem">
        <Info size={18} aria-hidden="true" />
        Catatan sistem
      </h2>
      <ul tabIndex={0} aria-label="Catatan sistem 30 hari terakhir">
        {notes.map(note => (
          <li key={`${note.number}-${note.at}`}>
            <strong>{`${note.number} · ${note.producer}`}</strong>
            <span>{note.text}</span>
            <time dateTime={note.at}>{formatDateTime(note.at)}</time>
          </li>
        ))}
      </ul>
    </section>
  )
}
