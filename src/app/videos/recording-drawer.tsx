'use client'

import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cartonTitle, dayLabel, recordedAtLabel, recordingIssueText } from '@/domain/recordings/format'
import { retentionExpired } from '@/domain/recordings/rules'
import { apiGet, apiSend, errorMessageOf } from '@/lib/api-client'
import type { RecordingDetail } from '@/server/services/recording-archive-service'
import { EventsTab, HoldControl, InfoTab, ItemsTab, PlayerArea } from './recording-parts'

type RecordingDrawerProps = { id: string | null; onClose: () => void; onChanged: () => void }

type Loaded = { detail: RecordingDetail; src: string | null; playError: string | null }

const load = async (id: string): Promise<Loaded | string> => {
  const result = await apiGet(`/api/v1/recordings/${id}`)
  if (!result.ok) return errorMessageOf(result)
  const detail = result.data as RecordingDetail
  if (detail.status !== 'tersimpan') return { detail, src: null, playError: null }
  const play = await apiSend(`/api/v1/recordings/${id}/play`, 'POST')
  return play.ok ? { detail, src: play.data.url as string, playError: null } : { detail, src: null, playError: errorMessageOf(play) }
}

export function RecordingDrawer({ id, onClose, onChanged }: RecordingDrawerProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const video = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    setLoaded(null)
    setError('')
    void load(id).then(result => {
      if (!active) return
      if (typeof result === 'string') setError(result)
      else setLoaded(result)
    })
    return () => {
      active = false
    }
  }, [id])

  const detail = loaded?.detail ?? null

  const sendHold = async (hold: boolean) => {
    if (!detail) return
    setBusy(true)
    setConfirming(false)
    const result = await apiSend(`/api/v1/recordings/${detail.id}/hold`, 'PUT', { hold })
    setBusy(false)
    if (!result.ok) return setError(errorMessageOf(result))
    setError('')
    setLoaded(current => (current ? { ...current, detail: result.data as RecordingDetail } : current))
    onChanged()
  }

  const toggleHold = () => {
    if (!detail) return
    if (detail.held && !detail.rejected && retentionExpired(new Date(detail.startedAt), new Date())) return setConfirming(true)
    void sendHold(!detail.held)
  }

  return (
    <Dialog open={id !== null} onOpenChange={next => !next && onClose()}>
      <DialogContent className="vr-drawer" showCloseButton={false}>
        <div className="vr-drawer-header">
          <DialogHeader>
            <DialogTitle>{detail ? `Rekaman ${cartonTitle(detail)}` : 'Rekaman'}</DialogTitle>
            <DialogDescription>{detail ? `${recordedAtLabel(detail.startedAt)} WIB · ${detail.packer ?? 'Packer tidak tercatat'} · ${detail.station ?? 'Stasiun tidak tercatat'}` : 'Memuat rekaman…'}</DialogDescription>
          </DialogHeader>
          <Button variant="outline" aria-label="Tutup rekaman" onClick={onClose}>
            <X size={18} aria-hidden="true" />
            Tutup
          </Button>
        </div>
        {error && (
          <p className="vr-player-message is-error" role="alert">
            {error}
          </p>
        )}
        {detail && loaded && (
          <div className="vr-drawer-body">
            <div className="vr-drawer-main">
              {recordingIssueText(detail) && (
                <p className="vr-issue" role="status">
                  {recordingIssueText(detail)}
                  {detail.rejected && ` · ${dayLabel(detail.rejected.at)} · ${detail.rejected.reason}`}
                </p>
              )}
              {detail.cancellation && (
                <p className="vr-cancelled" role="status">
                  Packing dibatalkan oleh {detail.cancellation.by} · {detail.cancellation.reason}
                </p>
              )}
              <PlayerArea detail={detail} src={loaded.src} error={loaded.playError} onVideo={element => (video.current = element)} />
            </div>
            <aside className="vr-drawer-side">
              <Tabs defaultValue="info" className="vr-tabs">
                <TabsList>
                  <TabsTrigger value="info">Informasi rekaman</TabsTrigger>
                  <TabsTrigger value="events">Urutan kejadian</TabsTrigger>
                  <TabsTrigger value="items">Barang</TabsTrigger>
                </TabsList>
                <TabsContent value="info">
                  <InfoTab detail={detail} />
                </TabsContent>
                <TabsContent value="events">
                  <EventsTab
                    detail={detail}
                    onSeek={seconds => {
                      if (video.current) video.current.currentTime = seconds
                    }}
                  />
                </TabsContent>
                <TabsContent value="items">
                  <ItemsTab detail={detail} />
                </TabsContent>
              </Tabs>
              <HoldControl detail={detail} busy={busy} onToggle={toggleHold} />
            </aside>
          </div>
        )}
        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogContent className="op-modal vr-confirm">
            <DialogHeader>
              <DialogTitle>Lepas tanda Legal hold?</DialogTitle>
              <DialogDescription>Video akan terhapus pada pembersihan berikutnya.</DialogDescription>
            </DialogHeader>
            <div className="vr-confirm-actions">
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Batal
              </Button>
              <Button onClick={() => void sendHold(false)}>Lepas tanda</Button>
            </div>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  )
}
