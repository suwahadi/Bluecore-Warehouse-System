import { SOURCE_DOCUMENTS, type SourceDocument } from '@/domain/sop/documents'
import type { SourceSummary } from '@/server/services/data-source-service'

export type SourceRow = { kind: 'table'; summary: SourceSummary } | { kind: 'document'; document: SourceDocument }

type SourceRowStatus = { label: 'Dipakai sistem' | 'Lihat dokumen' | 'Belum ada'; tone: 'tone-done' | 'tone-attention'; rank: 0 | 1 | 2 }

const MISSING: SourceRowStatus = { label: 'Belum ada', tone: 'tone-attention', rank: 2 }

export const sourceRows = (sources: SourceSummary[]): SourceRow[] => [
  ...sources.map(summary => ({ kind: 'table' as const, summary })),
  ...SOURCE_DOCUMENTS.map(document => ({ kind: 'document' as const, document })),
]

export const sourceRowKey = (row: SourceRow): string => (row.kind === 'table' ? `tabel:${row.summary.source}` : `dokumen:${row.document.id}`)

export const sourceRowInfo = (row: SourceRow): { name: string; file: string; use: string } => (row.kind === 'table' ? row.summary : row.document)

export const sourceRowStatus = (row: SourceRow): SourceRowStatus => {
  if (row.kind === 'table') return row.summary.active ? { label: 'Dipakai sistem', tone: 'tone-done', rank: 0 } : MISSING
  return row.document.link ? { label: 'Lihat dokumen', tone: 'tone-done', rank: 1 } : MISSING
}
