'use client'

import { useRef, useState } from 'react'
import { Ban, ShieldCheck } from 'lucide-react'
import { dayLabel, durationLabel, playerMessage, shortSha, sizeLabel, WEIGHT_CHECK_LABEL } from '@/domain/recordings/format'
import { RECORDING_STATUS_LABEL, type RecordingStatus } from '@/domain/recordings/rules'
import type { RecordingDetail, RecordingListItem } from '@/server/services/recording-archive-service'
import { settleDuration } from './video-duration'

const STATUS_TONE: Record<RecordingStatus, string> = {
  tersimpan: 'vr-pill-saved',
  menunggu: 'vr-pill-waiting',
  'terlalu-besar': 'vr-pill-large',
  'tidak-diunggah': 'vr-pill-gone',
  terhapus: 'vr-pill-gone',
}

export function StatusTags({ item }: { item: Pick<RecordingListItem, 'status' | 'cancelled' | 'held'> }) {
  return (
    <span className="vr-tags">
      <span className={`op-pill ${STATUS_TONE[item.status]}`}>{RECORDING_STATUS_LABEL[item.status]}</span>
      {item.cancelled && (
        <span className="op-pill vr-pill-cancelled">
          <Ban size={12} aria-hidden="true" />
          Dibatalkan
        </span>
      )}
      {item.held && (
        <span className="op-pill vr-pill-hold">
          <ShieldCheck size={12} aria-hidden="true" />
          Legal hold
        </span>
      )}
    </span>
  )
}

const SPEEDS = [
  { value: '0.5', label: '0,5×' },
  { value: '1', label: '1×' },
  { value: '1.5', label: '1,5×' },
  { value: '2', label: '2×' },
]

type PlayerAreaProps = { detail: RecordingDetail; src: string | null; error: string | null; onVideo: (video: HTMLVideoElement | null) => void }

export function PlayerArea({ detail, src, error, onVideo }: PlayerAreaProps) {
  const video = useRef<HTMLVideoElement | null>(null)
  const [speed, setSpeed] = useState('1')
  const message = playerMessage(detail)
  if (message)
    return (
      <p className="vr-player-message" role="status">
        {message}
      </p>
    )
  if (error)
    return (
      <p className="vr-player-message is-error" role="alert">
        {error}
      </p>
    )
  if (!src) return <p className="vr-player-message">Menyiapkan video…</p>
  return (
    <div className="vr-player">
      <video
        ref={element => {
          video.current = element
          onVideo(element)
        }}
        src={src}
        controls
        controlsList="nodownload"
        disablePictureInPicture
        preload="metadata"
        playsInline
        onContextMenu={event => event.preventDefault()}
        onLoadedMetadata={event => {
          event.currentTarget.playbackRate = Number(speed)
          settleDuration(event.currentTarget)
        }}
      />
      <label className="vr-speed">
        Kecepatan
        <select
          value={speed}
          onChange={event => {
            setSpeed(event.target.value)
            if (video.current) video.current.playbackRate = Number(event.target.value)
          }}
        >
          {SPEEDS.map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

type HoldControlProps = { detail: RecordingDetail; busy: boolean; onToggle: () => void }

const holdLabel = (detail: RecordingDetail): string => {
  if (!detail.held) return 'Tandai rekaman'
  return detail.canReleaseHold ? 'Rekaman ditandai' : 'Ditandai Superadmin'
}

export function HoldControl({ detail, busy, onToggle }: HoldControlProps) {
  if (detail.status === 'terhapus' && !detail.held) return null
  return (
    <section className="vr-hold" aria-label="Legal hold">
      <button type="button" className={detail.held ? 'is-held' : ''} aria-pressed={detail.held} disabled={busy || (detail.held && !detail.canReleaseHold)} onClick={onToggle}>
        <ShieldCheck size={18} aria-hidden="true" />
        {holdLabel(detail)}
      </button>
      {detail.hold && (
        <p className="vr-hold-by">
          Ditandai {detail.hold.by} · {dayLabel(detail.hold.at)}
        </p>
      )}
      <p>Penanda di aplikasi untuk rekaman yang ingin disimpan. Bukan salinan cadangan.</p>
      <p>{detail.rejected ? 'Video PO yang di-reject disimpan terus.' : 'Video bertanda tidak ikut terhapus setelah 90 hari.'}</p>
    </section>
  )
}

const kilograms = (grams: number): string => `${(grams / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`

const orDash = (value: number | null): string => (value === null ? '—' : String(value))

export function InfoTab({ detail }: { detail: RecordingDetail }) {
  const rows: Array<[string, string]> = [
    ['Sidik file (SHA-256)', shortSha(detail.sha256)],
    ['Ukuran', sizeLabel(detail.bytes)],
    ['Durasi', durationLabel(detail.durationMs)],
    ['Kamera', `${detail.deviceName}${detail.audio ? ' · dengan suara' : ''}`],
    ['Berat', detail.weightGrams === null ? '—' : `${kilograms(detail.weightGrams)}${detail.weightCheck ? ` · ${WEIGHT_CHECK_LABEL[detail.weightCheck]}` : ''}`],
    ['Jumlah scan', orDash(detail.scanned)],
    ['Salah scan', orDash(detail.wrongScans)],
    ['Ketik manual', orDash(detail.typedInputs)],
  ]
  return (
    <dl className="vr-info">
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd title={term.startsWith('Sidik') ? detail.sha256 : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function EventsTab({ detail, onSeek }: { detail: RecordingDetail; onSeek: (seconds: number) => void }) {
  if (detail.markers.length === 0) return <p className="vr-empty-tab">Belum ada penanda waktu untuk rekaman ini.</p>
  const playable = detail.status === 'tersimpan'
  return (
    <ol className="vr-events">
      {detail.markers.map(marker => (
        <li key={`${marker.at}-${marker.text}`}>
          <button type="button" disabled={!playable} onClick={() => onSeek(marker.at / 1000)}>
            <time>{durationLabel(marker.at)}</time>
            <span>{marker.text}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

export function ItemsTab({ detail }: { detail: RecordingDetail }) {
  return (
    <ul className="vr-items">
      {detail.items.map(item => (
        <li key={`${item.product}-${item.bn}`}>
          <strong>
            {item.product} {item.variant}
          </strong>
          <span>
            BN {item.bn || '—'} · ED {item.ed || '—'}
          </span>
          <span>
            Isi kardus {item.qty} pcs · Terscan {orDash(item.scanned)}
          </span>
        </li>
      ))}
    </ul>
  )
}
