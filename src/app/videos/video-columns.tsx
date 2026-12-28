import type { ReactNode } from 'react'
import { Play } from 'lucide-react'
import { cartonTitle, durationLabel, inputLabel, recordedAtLabel, recordingIssueText } from '@/domain/recordings/format'
import type { RecordingListItem } from '@/server/services/recording-archive-service'
import { StatusTags } from './recording-parts'

export type ArchiveColumn = { key: string; label: string; cell: (row: RecordingListItem, open: (id: string) => void) => ReactNode }

const PLAY: ArchiveColumn = {
  key: 'recording',
  label: 'Nomor PO · Produk · Kardus',
  cell: (row, open) => (
    <button type="button" className="vr-play" aria-label={`Putar rekaman ${cartonTitle(row)}`} onClick={() => open(row.id)}>
      <Play size={16} aria-hidden="true" />
      <span>
        <strong>{row.number}</strong>
        <small>
          {row.product} {row.variant} · Kardus {row.cartonIndex}
          {row.cartonTotal > 0 ? `/${row.cartonTotal}` : ''}
        </small>
        <code>{row.cartonCode}</code>
        {recordingIssueText(row) && <small>{recordingIssueText(row)}</small>}
      </span>
    </button>
  ),
}

const PRODUCER: ArchiveColumn = { key: 'producer', label: 'Produsen', cell: row => row.producer }

const REST: ArchiveColumn[] = [
  { key: 'time', label: 'Waktu rekam', cell: row => recordedAtLabel(row.startedAt) },
  {
    key: 'packer',
    label: 'Packer / stasiun',
    cell: row => (
      <span className="vr-stack">
        {row.packer ?? '—'}
        <small>{row.station ?? '—'}</small>
      </span>
    ),
  },
  { key: 'duration', label: 'Durasi', cell: row => durationLabel(row.durationMs) },
  { key: 'input', label: 'Input', cell: row => <span className={row.typedInputs ? 'vr-manual' : undefined}>{inputLabel(row.typedInputs)}</span> },
  { key: 'status', label: 'Status', cell: row => <StatusTags item={row} /> },
]

export const archiveColumns = (superadmin: boolean): ArchiveColumn[] => [PLAY, ...(superadmin ? [PRODUCER] : []), ...REST]
