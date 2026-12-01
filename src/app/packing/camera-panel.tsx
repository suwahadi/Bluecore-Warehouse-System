'use client'

import { useEffect, useRef } from 'react'
import { Camera, CameraOff, LoaderCircle, Mic, MicOff } from 'lucide-react'

export type CameraState = { status: 'off' | 'connecting' | 'ready' | 'error'; stream: MediaStream | null; audio: boolean }

export const clock = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

type CameraPanelProps = { camera: CameraState; recording: boolean; locked: boolean; elapsed: number; tracking: string; onConnect: () => void; onDisconnect: () => void }

export function CameraPanel({ camera, recording, locked, elapsed, tracking, onConnect, onDisconnect }: CameraPanelProps) {
  const video = useRef<HTMLVideoElement>(null)
  const ready = camera.status === 'ready'
  const connecting = camera.status === 'connecting'

  useEffect(() => {
    const element = video.current
    if (!element) return
    element.srcObject = camera.stream
    if (camera.stream) element.play().catch(() => undefined)
    return () => {
      element.srcObject = null
    }
  }, [camera.stream])

  return (
    <div className="camera-live-panel" data-camera-controls>
      <div className={`camera-preview camera-real-preview ${ready ? '' : 'camera-dead'}`}>
        <video ref={video} autoPlay muted playsInline className="camera-desk camera-live-video" aria-label="Pratinjau langsung kamera packing" hidden={!ready} />
        <div className="camera-top">
          <span className={recording && ready ? 'camera-rec' : 'camera-ready'} hidden={!ready && !connecting}>
            {ready ? (
              recording ? (
                <>
                  <i />
                  REC
                </>
              ) : (
                <>
                  <Camera size={15} />
                  KAMERA AKTIF
                </>
              )
            ) : (
              <>
                <LoaderCircle size={15} className="animate-spin" />
                MENGHUBUNGKAN
              </>
            )}
          </span>
          <span className="camera-timer" aria-label={`Durasi ${clock(elapsed)}, ${camera.audio ? 'audio mikrofon aktif' : 'tanpa audio'}`}>
            {clock(elapsed)}
            {camera.audio ? <Mic size={15} /> : <MicOff size={15} />}
          </span>
        </div>
        {!ready && (
          <div className="camera-live-placeholder">
            <CameraOff size={40} aria-hidden="true" />
            <strong>{connecting ? 'Menunggu izin kamera dan mikrofon' : camera.status === 'error' ? 'Kamera belum terhubung' : 'Kamera mati'}</strong>
            {connecting && <span>Pilih Izinkan di Chrome.</span>}
          </div>
        )}
        {ready && (
          <div className="camera-watermark">
            <span>BLUECORE · PRATINJAU LANGSUNG</span>
            <strong>{tracking || 'MENUNGGU RESI'}</strong>
            <span>{camera.audio ? 'AUDIO MIKROFON AKTIF' : 'TANPA AUDIO'}</span>
          </div>
        )}
        <div className="camera-meet-bar" role="group" aria-label="Pengaturan kamera">
          <button type="button" className="camera-connect-button" disabled={locked} onClick={ready || connecting ? onDisconnect : onConnect}>
            {ready ? 'Matikan kamera' : connecting ? 'Batalkan' : 'Hubungkan kamera'}
          </button>
        </div>
      </div>
    </div>
  )
}
