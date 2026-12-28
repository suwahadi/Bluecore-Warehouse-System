import { issueText } from '../po/number'
import type { RecordingStatus } from './rules'

const jakartaParts = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const jakartaDay = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'short', year: 'numeric' })

export const recordedAtLabel = (iso: string): string => {
  const part = Object.fromEntries(jakartaParts.formatToParts(new Date(iso)).map(item => [item.type, item.value]))
  return `${part.day} ${part.month} ${part.year} ${part.hour}.${part.minute}`
}

export const dayLabel = (iso: string): string => jakartaDay.format(new Date(iso))

export const durationLabel = (ms: number): string => {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export const inputLabel = (typedInputs: number | null): string => {
  if (typedInputs === null) return 'Tidak tercatat'
  return typedInputs > 0 ? `Ketik manual × ${typedInputs}` : 'Scanner'
}

export const sizeLabel = (bytes: number): string => `${(bytes / 1024 ** 2).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB`

export const shortSha = (sha256: string): string => `${sha256.slice(0, 12)}…`

type PlayerState = { status: RecordingStatus; station: string | null; purgedAt: string | null }

export const playerMessage = ({ status, station, purgedAt }: PlayerState): string | null => {
  const where = station ? `stasiun ${station}` : 'PC stasiun'
  if (status === 'menunggu') return `Video belum diunggah dari ${where}.`
  if (status === 'terlalu-besar') return `Video lebih dari 2 GB sehingga tidak diunggah. File ada di folder rekaman ${where}.`
  if (status === 'tidak-diunggah') return `Video tidak diunggah dan masa simpan 90 hari sudah lewat. File mungkin masih ada di folder rekaman ${where}.`
  if (status === 'terhapus') return `Video terhapus ${purgedAt ? `${dayLabel(purgedAt)} ` : ''}karena melewati masa simpan 90 hari.`
  return null
}

export const cartonTitle = (row: { number: string; cartonIndex: number; cartonTotal: number }): string => `${row.number} · Kardus ${row.cartonIndex}${row.cartonTotal > 0 ? `/${row.cartonTotal}` : ''}`

export const recordingIssueText = (row: { issue: number; rejected: { reason: string; at: string } | null }): string | null => (row.rejected ? `Terbitan ke-${row.issue} · sudah di-reject` : issueText(row.issue))

export const WEIGHT_CHECK_LABEL = { sesuai: 'Sesuai label', menyimpang: 'Menyimpang dari label', manual: 'Ditulis manual' } as const
