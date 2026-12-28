'use client'

import { useCallback, useEffect, useReducer, useRef, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Camera, Check, CircleAlert, CircleCheck, Clock3, LoaderCircle, Maximize, Monitor, PackageMinus, Scale, ScanBarcode, ScanLine, Square, SquareCheckBig, SquareX, Tag, X } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { IssueTag } from '@/components/workspace/issue-tag'
import { stationLabel } from '@/domain/packing/lock'
import { recordingPath, recordingSidecar, type RecordingData } from '@/domain/packing/recording'
import { classifyScan, type ScanInput } from '@/domain/packing/scan'
import type { SopBundle } from '@/domain/sop/catalog'
import { formatDiffGrams, formatGrams, formatKg, formatKgShort, MANUAL_WEIGHT_HINT, manualConfirmMessage } from '@/domain/packing/weight'
import { apiGet, apiSend, errorMessageOf, retryable } from '@/lib/api-client'
import type { StationOverview } from '@/server/services/packing-service'
import { CAMERA_OFF, closeDevices, openDevices } from './camera'
import { CameraPanel, clock, type CameraState } from './camera-panel'
import { chooseFolder, folderReady, folderSupported, freeRecordingPath, hashBlob, loadFolder, writeRecording, type RecordingFolder } from './folder'
import { beep } from './beep'
import { ErrorNotice } from './error-notice'
import { FolderSetup } from './folder-setup'
import { BarcodeEntry, CartonEntry } from './manual-entry'
import { PackingGuide } from './packing-guide'
import { PoCartonsPanel } from './po-cartons-panel'
import { ProductPhoto } from './product-photo'
import { startRecording, type CartonRecording } from './recorder'
import { closeRequest, type PendingSave } from './close-request'
import { useRecordingUploads } from './recording-uploads'
import { uploadStatusText } from './upload-queue'
import { routeKey, typedByHand } from './scanner-keys'
import { SavedWindow } from './saved-window'
import { closeLabel, enterWeight, INITIAL_STATION, savedNext, stationReducer, stationStep, type StationState } from './station-reducer'
import { StickerThumb } from './sticker-thumb'

const STEPS = ['Aktifkan Kamera', 'Mulai Packing', 'Scan tiap pcs', 'Timbang', 'Tutup, scan BARCODE KARDUS', 'Rekaman tersimpan']
const PHASE_ATTRIBUTE = {
  idle: 'IDLE',
  scan: 'VALIDATING',
  weigh: 'COMPLETE',
  close: 'COMPLETE',
  saving: 'FINALIZING',
} as const

type StationProps = {
  packer: string
  producer: string
  station: string
  initial: StationOverview
  sop: SopBundle
}

function FillBar({ value, max }: { value: number; max: number }) {
  const fill = useRef<HTMLElement>(null)
  useEffect(() => {
    fill.current?.style.setProperty('width', `${max > 0 ? (value / max) * 100 : 0}%`)
  }, [value, max])
  return (
    <div className="obk-bar" role="progressbar" aria-label="Isi kardus" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
      <i ref={fill} />
    </div>
  )
}

const loadFinalizer = () => import('./finalize-video')

const cartonLabel = (row: { number: string; index: number; total: number }): string => `${row.number} · Kardus ${row.index}/${row.total}`

const markerFor = (state: StationState, input: ScanInput, code: string): string | null => {
  const carton = state.carton
  if (!carton || input.kind === 'po') return null
  if (input.kind === 'carton-barcode' || input.kind === 'carton-code') {
    const own = closeLabel(state, input).kind === 'close'
    if (state.phase === 'close') return own ? 'Label discan ulang, kardus ditutup' : null
    return own ? null : `Label kardus lain discan: ${code}`
  }
  if (state.phase !== 'scan') return null
  return input.kind === 'product' && input.ean13 === carton.ean13 ? `Pcs ${state.scanned + 1} dari ${carton.qty}` : `Barang salah: ${code}`
}

export function PackingStation({ packer, producer, station, initial, sop }: StationProps) {
  const router = useRouter()
  const [state, dispatch] = useReducer(stationReducer, INITIAL_STATION)
  const [overview, setOverview] = useState(initial)
  const [camera, setCamera] = useState<CameraState>({
    status: 'off',
    stream: null,
    audio: false,
  })
  const [supported, setSupported] = useState(true)
  const [folder, setFolder] = useState<RecordingFolder | null>(null)
  const [granted, setGranted] = useState(false)
  const uploads = useRecordingUploads()
  const uploadStatus = uploadStatusText(uploads.pending, uploads.lastError)
  const [opening, setOpening] = useState(false)
  const [idleError, setIdleError] = useState('')
  const [busy, setBusy] = useState(false)
  const [weightText, setWeightText] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [typed, setTyped] = useState('')
  const [focused, setFocused] = useState(true)
  const [guideOpen, setGuideOpen] = useState(false)
  const [holdOpen, setHoldOpen] = useState(false)
  const [holdQty, setHoldQty] = useState('')
  const [holdReason, setHoldReason] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [pending, setPending] = useState<PendingSave | null>(null)
  const [saveError, setSaveError] = useState('')
  const stateRef = useRef(state)
  const streamRef = useRef<MediaStream | null>(null)
  const connection = useRef(0)
  const recordingRef = useRef<CartonRecording | null>(null)
  const buffer = useRef('')
  const typedFrom = useRef(0)
  const activity = useRef(false)
  const savedFor = useRef<string | null>(null)
  const handleCode = useRef<(code: string, typed: boolean) => void>(() => undefined)
  const dialogOpen = useRef(false)
  const carton = state.carton
  const recording = carton !== null && state.phase !== 'idle'

  useEffect(() => {
    stateRef.current = state
    dialogOpen.current = holdOpen || cancelOpen || guideOpen
  })

  const notify = useCallback((tone: 'info' | 'error' | 'success', text: string) => dispatch({ type: 'notice', tone, text }), [])

  const refresh = useCallback(async () => {
    const result = await apiGet('/api/v1/packing/station')
    if (result.ok) setOverview(result.data)
  }, [])

  const connect = useCallback(async () => {
    const attempt = ++connection.current
    setCamera(current => ({ ...current, status: 'connecting' }))
    try {
      const devices = await openDevices()
      if (attempt !== connection.current) return closeDevices(devices.stream)
      if (streamRef.current) closeDevices(streamRef.current)
      streamRef.current = devices.stream
      for (const track of devices.stream.getVideoTracks()) track.addEventListener('ended', () => setCamera(current => (current.stream === devices.stream ? { ...current, status: 'error' } : current)))
      setCamera({
        status: 'ready',
        stream: devices.stream,
        audio: devices.audio,
      })
    } catch {
      if (attempt === connection.current) setCamera({ status: 'error', stream: null, audio: false })
    }
  }, [])

  const disconnect = useCallback(() => {
    connection.current++
    if (streamRef.current) closeDevices(streamRef.current)
    streamRef.current = null
    setCamera({ status: 'off', stream: null, audio: false })
  }, [])

  useEffect(() => {
    void connect()
    return () => {
      connection.current++
      if (streamRef.current) closeDevices(streamRef.current)
    }
  }, [connect])

  useEffect(() => {
    void loadFinalizer().catch(() => null)
  }, [])

  useEffect(() => {
    const available = folderSupported()
    setSupported(available)
    if (!available) return
    void loadFolder().then(async loaded => {
      setFolder(loaded)
      setGranted(loaded ? await folderReady(loaded, false) : false)
    })
  }, [])

  useEffect(() => {
    const update = () => setFocused(document.hasFocus())
    update()
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    return () => {
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
    }
  }, [])

  const openWith = async (text: string, typed: boolean) => {
    if (opening) return
    setIdleError('')
    if (!folderSupported()) return setIdleError('Packing butuh Chrome atau Edge untuk menyimpan rekaman ke folder PC.')
    if (!folder || !(await folderReady(folder, false).catch(() => false))) {
      setGranted(false)
      return setIdleError(folder ? 'Izin folder rekaman perlu diberikan lagi. Klik Izinkan folder rekaman, lalu scan label lagi.' : 'Folder rekaman belum diatur. Klik Atur folder rekaman, lalu scan label lagi.')
    }
    const stream = camera.status === 'ready' ? camera.stream : null
    if (!stream || !stream.getVideoTracks().some(track => track.readyState === 'live')) return setIdleError(CAMERA_OFF)
    setOpening(true)
    const result = await apiSend('/api/v1/packing/open', 'POST', { text })
    setOpening(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) {
      beep(3, 'error')
      return setIdleError(errorMessageOf(result))
    }
    let started: CartonRecording
    try {
      started = startRecording(stream)
    } catch {
      await apiSend(`/api/v1/packing/cartons/${result.data.carton.id}/cancel`, 'POST', { openId: result.data.openId, scanned: 0, lack: false })
      return setIdleError(CAMERA_OFF)
    }
    started.mark(`Label discan: ${result.data.carton.code}`)
    recordingRef.current = started
    activity.current = true
    setElapsed(0)
    setWeightText('')
    dispatch({
      type: 'opened',
      openId: result.data.openId,
      carton: result.data.carton,
      typed,
    })
  }

  const retarget = async (labelText: string, typed: boolean) => {
    const current = stateRef.current
    if (!current.carton || !current.openId || busy) return
    setBusy(true)
    const result = await apiSend(`/api/v1/packing/cartons/${current.carton.id}/retarget`, 'POST', { openId: current.openId, labelText })
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) {
      beep(3, 'error')
      return notify('error', errorMessageOf(result))
    }
    recordingRef.current?.mark(`Kardus fisik: ${result.data.carton.code}`)
    dispatch({
      type: 'retargeted',
      openId: result.data.openId,
      carton: result.data.carton,
      labelText,
      typed,
    })
  }

  const onCode = (code: string, typed: boolean) => {
    const current = stateRef.current
    if (current.phase === 'idle') return void openWith(code, typed)
    const input = classifyScan(code)
    activity.current = true
    if (current.phase === 'close' && !current.broken) {
      const action = closeLabel(current, input)
      if (action.kind === 'retarget') return void retarget(action.labelText, typed)
    }
    const marker = markerFor(current, input, code)
    if (marker) recordingRef.current?.mark(marker)
    const next = stationReducer(current, { type: 'scan', input, typed })
    if (next.scanned > current.scanned) beep(next.phase === 'weigh' ? 2 : 1, 'ok')
    else if (next.notice?.tone === 'error' && next.notice !== current.notice) beep(3, 'error')
    dispatch({ type: 'scan', input, typed })
  }

  useEffect(() => {
    handleCode.current = onCode
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      activity.current = true
      const target = event.target instanceof HTMLElement ? event.target : null
      const current = stateRef.current
      const action = routeKey({
        key: event.key,
        ctrl: event.ctrlKey || event.metaKey || event.altKey,
        buffer: buffer.current,
        inField: !!target?.closest('input, textarea, select, [data-manual-entry]'),
        dialogOpen: dialogOpen.current,
        cartonOpen: current.carton !== null,
        saving: current.phase === 'saving',
      })
      if (action.kind === 'ignore') return
      event.preventDefault()
      event.stopPropagation()
      if (action.kind === 'append') {
        if (buffer.current === '') typedFrom.current = event.timeStamp
        buffer.current += event.key
        setTyped(buffer.current)
      } else if (action.kind === 'cancel') setCancelOpen(true)
      else {
        const code = buffer.current.trim()
        const typed = typedByHand(buffer.current.length, event.timeStamp - typedFrom.current)
        buffer.current = ''
        setTyped('')
        handleCode.current(code, typed)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useEffect(() => {
    if (!state.notice || state.broken) return
    const timer = setTimeout(() => dispatch({ type: 'clear-notice' }), state.notice.tone === 'error' ? 6000 : 4500)
    return () => clearTimeout(timer)
  }, [state.notice, state.broken])

  useEffect(() => {
    if (!carton) return
    const timer = setInterval(() => {
      const active = recordingRef.current
      if (!active) return
      setElapsed(Math.floor((Date.now() - active.startedAt.getTime()) / 1000))
      if (!active.healthy() && !stateRef.current.broken && stateRef.current.phase !== 'saving') dispatch({ type: 'recording-broken' })
    }, 500)
    return () => clearInterval(timer)
  }, [carton])

  useEffect(() => {
    if (!carton || !state.openId) return
    const openId = state.openId
    const stillOpen = () => stateRef.current.openId === openId && stateRef.current.phase !== 'saving'
    const timer = setInterval(async () => {
      if (!activity.current || !stillOpen()) return
      activity.current = false
      const result = await apiSend(`/api/v1/packing/cartons/${carton.id}/heartbeat`, 'POST', { openId })
      if (result.ok || retryable(result.status) || !stillOpen()) return
      if (result.status === 401) return router.replace('/login')
      recordingRef.current?.discard()
      recordingRef.current = null
      dispatch({ type: 'cancelled' })
      dispatch({ type: 'notice', tone: 'error', text: errorMessageOf(result) })
    }, 60_000)
    return () => clearInterval(timer)
  }, [carton, state.openId, router])

  const persist = async (save: PendingSave) => {
    setPending(save)
    setSaveError('')
    if (!folder) return setSaveError('Folder rekaman belum diatur.')
    try {
      await writeRecording(folder.handle, save.recording.path, save.blob, save.sidecar)
    } catch (error) {
      setGranted(await folderReady(folder, false).catch(() => false))
      return setSaveError(error instanceof Error ? error.message : 'Folder rekaman tidak bisa ditulis.')
    }
    const result = await apiSend(`/api/v1/packing/cartons/${save.cartonId}/close`, 'POST', closeRequest(save))
    if (result.status === 401) return router.replace('/login')
    if (retryable(result.status)) return setSaveError(errorMessageOf(result))
    setPending(null)
    recordingRef.current = null
    if (result.ok) {
      uploads.enqueue(save.recording, save.blob)
      const closed = stateRef.current.carton
      beep(2, 'ok')
      dispatch({
        type: 'saved',
        message: result.data.message,
        ...(closed ? savedNext(closed) : { next: null, poDone: false }),
      })
    } else {
      dispatch({ type: 'cancelled' })
      notify('error', errorMessageOf(result))
    }
    void refresh()
  }

  const finish = async () => {
    const current = stateRef.current
    const active = recordingRef.current
    if (!current.carton || !current.openId || current.weightGrams === null || !active) return
    if (!folder) return setSaveError('Folder rekaman belum diatur.')
    const stopped = await active.stop()
    const { container, endedAt, markers } = stopped
    const blob = await loadFinalizer().then(
      module => module.finalizeVideo(stopped.blob, container),
      () => stopped.blob,
    )
    const name = { number: current.carton.number, index: current.carton.index, ean13: current.carton.ean13 }
    const path = await freeRecordingPath(folder.handle, name, active.startedAt, container).catch(() => recordingPath(name, active.startedAt, container))
    const data: RecordingData = {
      id: active.id,
      path,
      container,
      bytes: blob.size,
      durationMs: Math.max(1, endedAt.getTime() - active.startedAt.getTime()),
      sha256: await hashBlob(blob),
      startedAt: active.startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
      audio: camera.audio,
      device: folder.device,
    }
    const sidecar = recordingSidecar({
      recording: data,
      carton: {
        code: current.carton.code,
        number: current.carton.number,
        index: current.carton.index,
        total: current.carton.total,
        bn: current.carton.bn,
        ed: current.carton.ed,
      },
      packer,
      station,
      weightGrams: current.weightGrams,
      scanned: current.scanned,
      markers,
    })
    await persist({
      cartonId: current.carton.id,
      openId: current.openId,
      blob,
      recording: data,
      sidecar,
      scanned: current.scanned,
      weightGrams: current.weightGrams,
      labelText: current.closing ?? current.carton.barcode ?? current.carton.code,
      weightConfirmation: current.confirmation,
      wrongScans: current.wrongScans,
      typedInputs: current.typedInputs,
      markers,
    })
  }

  useEffect(() => {
    if (state.phase !== 'saving' || !state.openId || savedFor.current === state.openId) return
    savedFor.current = state.openId
    void finish()
  })

  const retrySave = async () => {
    if (!pending) return
    if (folder && !(await folderReady(folder, true).catch(() => false))) {
      setGranted(false)
      return setSaveError('Izin folder rekaman belum diberikan.')
    }
    setGranted(true)
    await persist(pending)
  }

  const saveHold = async () => {
    const current = stateRef.current
    if (!current.carton || !current.openId) return
    setBusy(true)
    const result = await apiSend(`/api/v1/packing/cartons/${current.carton.id}/holds`, 'POST', { openId: current.openId, qty: Number(holdQty), reason: holdReason })
    setBusy(false)
    if (result.status === 401) return router.replace('/login')
    if (!result.ok) return notify('error', errorMessageOf(result))
    setHoldOpen(false)
    setHoldQty('')
    setHoldReason('')
    recordingRef.current?.mark(result.data.message)
    notify('success', result.data.message)
  }

  const cancel = async (lack: boolean) => {
    const current = stateRef.current
    setCancelOpen(false)
    if (!current.carton || !current.openId) return
    recordingRef.current?.discard()
    recordingRef.current = null
    const result = await apiSend(`/api/v1/packing/cartons/${current.carton.id}/cancel`, 'POST', { openId: current.openId, scanned: current.scanned, lack })
    if (result.status === 401) return router.replace('/login')
    dispatch({ type: 'cancelled' })
    if (!result.ok) notify('error', errorMessageOf(result))
    void refresh()
  }

  const submitWeight = () => {
    const current = stateRef.current
    const step = enterWeight(current, weightText)
    step.markers.forEach(marker => recordingRef.current?.mark(marker))
    if (step.state.notice?.tone === 'error') beep(3, 'error')
    setWeightText('')
    dispatch({ type: 'weight-entered', text: weightText })
  }

  const leave = () => {
    if (state.phase === 'saving') return notify('info', 'Tunggu rekaman selesai disimpan, lalu tutup.')
    if (carton) return setCancelOpen(true)
    router.push('/')
  }

  const guardHome = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!carton) return
    event.preventDefault()
    notify('info', 'Selesaikan atau batalkan kardus sebelum kembali ke beranda.')
  }

  const fullscreen = () => {
    if (document.fullscreenElement) return void document.exitFullscreen()
    document.documentElement.requestFullscreen().catch(() => notify('info', 'Layar penuh tidak tersedia di browser ini.'))
  }

  const cameraReady = camera.status === 'ready'
  const step = stationStep(state, cameraReady) - 1
  const remaining = carton ? carton.qty - state.scanned : 0
  const full = carton !== null && remaining === 0
  const clearSaved = useCallback(() => dispatch({ type: 'clear-saved' }), [])

  return (
    <div className="kiosk kiosk-v1 obk-kiosk" data-phase={PHASE_ATTRIBUTE[state.phase]} data-error={state.wrong ? 'wrong-sku' : ''} data-closing={state.phase === 'weigh' ? 'lock' : state.phase === 'close' ? 'close' : ''}>
      <header className="kiosk-header">
        <Link href="/" aria-label="Kembali ke beranda" onClick={guardHome}>
          <Logo label={producer || undefined} />
        </Link>
        <Link className="staff-kiosk-home" href="/" onClick={guardHome}>
          Beranda
        </Link>
        <div className="kiosk-location">
          <Monitor size={21} />
          <strong>{stationLabel(station)}</strong>
          <span>{packer}</span>
        </div>
        <div className="kiosk-devices">
          <span>
            <Camera size={18} />
            {camera.status === 'ready' ? 'Kamera terhubung' : camera.status === 'connecting' ? 'Menghubungkan kamera…' : 'Kamera belum aktif'}
          </span>
          <span>
            <ScanLine size={18} />
            {focused ? 'Scanner siap' : 'Klik layar ini'}
          </span>
          <button type="button" aria-label="Layar penuh" onClick={fullscreen}>
            <Maximize size={19} />
          </button>
          <button type="button" className="kiosk-close" aria-label="Tutup stasiun dan kembali" onClick={leave}>
            <X size={20} />
            Tutup
          </button>
        </div>
      </header>
      <PackingGuide open={guideOpen} onOpenChange={setGuideOpen} className="with-packing-progress" sop={sop}>
        <div className="packing-progress">
          <ol aria-label="Tahapan packing">
            {STEPS.map((label, index) => (
              <li key={label} className={index < step ? 'done' : index === step ? 'current' : 'pending'} aria-current={index === step ? 'step' : undefined}>
                <span className="packing-progress-number" aria-hidden="true">
                  {index === 5 && state.phase === 'saving' ? <LoaderCircle size={17} className="packing-progress-spinner" /> : index < step ? <Check size={17} /> : index + 1}
                </span>
                <span>{label}</span>
              </li>
            ))}
          </ol>
          <span className="sr-only" role="status">{STEPS[step] ? `Tahap ${step + 1} dari ${STEPS.length}: ${STEPS[step]}` : 'Rekaman tersimpan. Semua tahap selesai.'}</span>
        </div>
      </PackingGuide>
      {carton && state.phase !== 'saving' && (
        <div className="order-strip">
          <div className="order-strip-main">
            <div className="order-head-v1">
              <div className="order-tags">
                <span className="channel-tag">{carton.producer}</span>
                <span className="courier-tag">
                  Kardus {carton.index} / {carton.total}
                </span>
                {carton.box && <span className="courier-tag">{carton.box.replace('Kardus ', '')}</span>}
                <span className={`record-pill ${camera.status === 'ready' ? '' : 'record-paused'}`}>
                  <i />
                  {camera.status === 'ready' ? 'REC' : 'TERPUTUS'}
                </span>
                {!camera.audio && <span className="courier-tag">Tanpa suara</span>}
              </div>
              <div className="order-number">
                <span>NO. PO</span>
                <strong>{carton.number}</strong>
                <IssueTag issue={carton.issue} />
              </div>
            </div>
          </div>
          <div className="order-strip-side">
            <div className="buyer-note buyer-note-v1">
              <Tag size={18} />
              <span>
                <b>BN {carton.bn}</b>ED {carton.ed}
              </span>
            </div>
            {state.phase === 'close' && (
              <p className="obk-close-facts">
                {`${state.scanned} / ${carton.qty} pcs ✓ · ${formatGrams(state.weightGrams ?? 0)} ✓`}
                <button type="button" onClick={() => dispatch({ type: 'edit-weight' })}>
                  ubah
                </button>
              </p>
            )}
          </div>
        </div>
      )}
      <main className="kiosk-main">
        <div className="kiosk-left">
          <div className="station-notices">
            {state.notice && (
              <div className={`scan-notice obk-tone-${state.notice.tone}`} role={state.notice.tone === 'error' ? 'alert' : 'status'}>
                {state.notice.tone === 'error' ? <CircleAlert size={28} /> : <CircleCheck size={28} />}
                <strong>{state.notice.text}</strong>
              </div>
            )}
            {recording && camera.status !== 'ready' && (
              <div className="camera-alarm" role="alert">
                <Camera size={64} />
                <div>
                  <strong>KAMERA / MIKROFON BELUM SIAP</strong>
                  <span>Hubungkan kamera sebelum melanjutkan.</span>
                </div>
              </div>
            )}
            {uploadStatus && (
              <p className="upload-status" role="status">
                {uploadStatus}
              </p>
            )}
            {saveError && (
              <div className="local-video-error" role="alert" data-camera-controls>
                <strong>{`Belum tersimpan: ${saveError} Jangan tutup halaman ini.`}</strong>
                {pending && (
                  <button type="button" onClick={() => void retrySave()}>
                    Simpan ulang rekaman
                  </button>
                )}
              </div>
            )}
          </div>
          {carton && state.phase === 'weigh' && state.pending && (
            <div className="obk-weight-warn" role="alert">
              <strong>BERAT TIDAK SESUAI (selisih {formatDiffGrams(state.pending.diffGrams)})</strong>
              <span>
                Berat di label {formatKg(state.pending.labelGrams)} · ditimbang {formatGrams(state.weightGrams ?? 0)}. Tampilkan isi kardus ke kamera dengan jelas, lalu tekan <b>Enter</b>. Kardus tetap masuk dan dicatat.
              </span>
            </div>
          )}
          {carton && state.phase === 'weigh' && !state.pending && carton.labelWeightGrams === null && (
            <div className={`obk-weight-manual${state.manualPending ? ' is-confirm' : ''}`} role="status">
              <strong>{state.manualPending ? 'TEKAN ENTER SEKALI LAGI' : 'BERAT DITULIS MANUAL'}</strong>
              <span>{state.manualPending && state.weightGrams !== null ? manualConfirmMessage(state.weightGrams) : MANUAL_WEIGHT_HINT}</span>
            </div>
          )}
          {carton && state.phase !== 'saving' && state.phase !== 'idle' && (
            <div className={`scan-instruction obk-instruction is-${state.phase}`} role="status">
              {state.phase === 'weigh' && <Scale size={56} />}
              {state.phase === 'scan' && <ProductPhoto ean13={carton.ean13} name={`${carton.product} ${carton.variant}`} />}
              {state.phase === 'scan' && (
                <>
                  <div>
                    <strong>SCAN KODE BATANG DI KEMASAN</strong>
                  </div>
                  <em>
                    {state.scanned} / {carton.qty}
                    <small>pcs</small>
                  </em>
                </>
              )}
              {state.phase === 'weigh' && (
                <form
                  data-manual-entry
                  onSubmit={event => {
                    event.preventDefault()
                    submitWeight()
                  }}
                >
                  <div>
                    <strong>TIMBANG KARDUS</strong>
                    <span>Timbang kardus, tulis beratnya di stiker kardus, lalu ketik berat di sini dan tekan Enter.</span>
                  </div>
                  <label className="obk-weight">
                    <input
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label="Berat kardus (gram)"
                      placeholder="12550"
                      autoFocus
                      value={weightText}
                      onChange={event => setWeightText(event.target.value)}
                      onKeyDown={event => {
                        if (event.key !== 'Escape') return
                        event.preventDefault()
                        setCancelOpen(true)
                      }}
                    />
                    <span aria-hidden="true">g</span>
                  </label>
                  <button type="submit">
                    Simpan berat
                    <kbd>ENTER</kbd>
                  </button>
                </form>
              )}
              {state.phase === 'close' && (
                <div className="obk-close-main">
                  <strong>Selesaikan pengemasan kardus dengan scan BARCODE KARDUS di label PRODUKSI</strong>
                  <StickerThumb kind="produksi" />
                </div>
              )}
            </div>
          )}
          {state.phase !== 'close' && (
            <section id="station-workspace" className="packing-workspace" aria-live="polite">
              <div className="workspace-body">
                {state.phase === 'idle' && (
                  <div className="obk-idle">
                    {state.saved ? (
                      <SavedWindow key={`${state.saved.title}-${state.saved.detail}`} saved={state.saved} onDone={clearSaved} />
                    ) : cameraReady ? (
                      <div className="obk-stage obk-stage-po" role="status">
                        <p className="obk-pill">Siap mulai packing?</p>
                        <p className="obk-who">{`${packer} · ${stationLabel(station)}`}</p>
                        <h1>{opening ? 'Membuka kardus…' : 'Scan barcode NOMOR PO untuk mulai packing baru'}</h1>
                        <StickerThumb kind="fulfillment" />
                      </div>
                    ) : (
                      <div className="obk-stage obk-stage-camera" role="status">
                        <Camera size={64} aria-hidden="true" />
                        <h1>Aktifkan kamera</h1>
                        <p>Pilih kamera di panel kanan. Pastikan meja packing terlihat. →</p>
                      </div>
                    )}
                    {idleError && <ErrorNotice text={idleError} />}
                    {cameraReady && (
                      <div className="obk-manual-bar">
                        <CartonEntry id="manual-resi" label="Barcode gagal discan? Ketik nomor PO (penuh atau 0047)" field="Nomor PO" placeholder="0045 / PO.0045/CNTG/FLEXO/2026" onSubmit={text => void openWith(text, true)} />
                      </div>
                    )}
                    {cameraReady && state.lastSaved && (
                      <div className="idle-sample">
                        <CircleCheck size={19} />
                        <span>
                          Terakhir tersimpan: <b>{cartonLabel(state.lastSaved)}</b>
                        </span>
                      </div>
                    )}
                  </div>
                )}
                {carton && (state.phase === 'scan' || state.phase === 'weigh') && (
                  <div className={`item-table-wrap ${full ? 'is-locked' : ''}`}>
                    <table className="item-table obk-table">
                      <thead>
                        <tr>
                          <th>Nama Produk</th>
                          <th>Netto</th>
                          <th>Qty</th>
                          <th aria-label="Cek">
                            <Check size={16} />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {state.wrong && (
                          <tr className="flag-red">
                            <td>
                              <div className="item-name-cell">
                                <div>
                                  <strong>Barang tidak dikenal</strong>
                                  <code>{state.wrong}</code>
                                </div>
                              </div>
                            </td>
                            <td colSpan={2} className="wrong-row-note">
                              Bukan isi kardus ini · sisihkan
                            </td>
                            <td className="check-cell">
                              <span className="row-flag">
                                <SquareX size={28} aria-hidden="true" />
                                <small>SALAH</small>
                              </span>
                            </td>
                          </tr>
                        )}
                        <tr className={`flag-${full ? 'green' : 'yellow row-active'}`}>
                          <td>
                            <div className="item-name-cell">
                              <div>
                                <strong>
                                  {carton.product} {carton.variant}
                                </strong>
                                <code>{carton.ean13}</code>
                                <FillBar value={state.scanned} max={carton.qty} />
                              </div>
                            </div>
                          </td>
                          <td>{carton.variant}</td>
                          <td className="qty-cell">
                            <strong>{state.scanned}</strong>
                            <span>/ {carton.qty} pcs</span>
                          </td>
                          <td className="check-cell">
                            <span className="row-flag">
                              {full ? <SquareCheckBig size={28} aria-hidden="true" /> : <Square size={28} aria-hidden="true" />}
                              <small>{full ? 'LENGKAP' : `KURANG ${remaining}`}</small>
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <p className="item-table-note">
                      <span className="legend green">Lengkap</span>
                      <span className="legend yellow">Belum lengkap</span>
                      <span className="legend red">Salah scan</span>
                    </p>
                  </div>
                )}
                {state.phase === 'saving' && (
                  <div className="saved-screen">
                    <LoaderCircle size={94} className="animate-spin" />
                    <h1>{saveError ? 'BELUM TERSIMPAN' : 'MENYIMPAN...'}</h1>
                    <p>{`${carton ? cartonLabel(carton) : ''} · ${clock(elapsed)}`}</p>
                    <span>Menulis file video ke folder lokal. Tunggu sampai tersimpan.</span>
                  </div>
                )}
              </div>
            </section>
          )}
          {state.phase === 'close' && carton && <CartonEntry id="manual-close" label="Barcode tidak terbaca? Ketik 14 digit BARCODE KARDUS di stiker PRODUKSI" field="Barcode kardus" placeholder="14 digit, mis. 12 4026 9370 1878" onSubmit={text => onCode(text, true)} />}
          {state.phase === 'scan' && <BarcodeEntry id="manual-barcode" label="Barcode tidak terbaca? Ketik angka barcode" placeholder="Ketik barcode pada label barang" onSubmit={text => onCode(text, true)} />}
        </div>
        <aside className="kiosk-aside">
          <div id="station-camera" className="pk-camera-title">
            <strong>
              <Camera size={18} aria-hidden="true" />
              Kamera
            </strong>
          </div>
          <CameraPanel camera={camera} recording={recording} elapsed={elapsed} tracking={carton ? cartonLabel(carton) : ''} locked={recording} onConnect={() => void connect()} onDisconnect={disconnect} />
          <FolderSetup
            key={folder?.device.id ?? 'none'}
            supported={supported}
            folder={folder}
            granted={granted}
            onChoose={name =>
              void chooseFolder(name)
                .then(chosen => {
                  setFolder(chosen)
                  setGranted(true)
                  uploads.resume()
                })
                .catch(() => undefined)
            }
            onAllow={() =>
              folder &&
              void folderReady(folder, true).then(allowed => {
                setGranted(allowed)
                if (allowed) uploads.resume()
              })
            }
            onUploadOld={uploads.uploadOld}
          />
          {carton ? (
            <PoCartonsPanel carton={carton} scanned={state.scanned} />
          ) : (
            <section className="obk-resi" aria-label="Kardus hari ini">
              <div className="obk-resi-part">
                <h3>
                  <CircleCheck size={18} aria-hidden="true" />
                  Selesai hari ini
                  <b>{overview.doneToday.length}</b>
                </h3>
                {overview.doneToday.length ? (
                  <ul>
                    {overview.doneToday.map(row => (
                      <li key={`${row.number}-${row.index}`} className="is-done">
                        <Check size={18} aria-hidden="true" />
                        <span>
                          <strong>{cartonLabel(row)}</strong>
                          <small>{`${row.product} ${row.variant}`}</small>
                          <IssueTag issue={row.issue} />
                        </span>
                        <em>{formatKgShort(row.weightGrams)}</em>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Belum ada kardus selesai.</p>
                )}
              </div>
              <div className="obk-resi-part is-pending">
                <h3>
                  <Clock3 size={18} aria-hidden="true" />
                  Pending
                  <b>{overview.pendingTotal}</b>
                </h3>
                {overview.pending.length ? (
                  <ul>
                    {overview.pending.map(row => (
                      <li key={`${row.number}-${row.index}`}>
                        <Square size={18} aria-hidden="true" />
                        <span>
                          <strong>{cartonLabel(row)}</strong>
                          <small>{`${row.product} ${row.variant}`}</small>
                          <IssueTag issue={row.issue} />
                        </span>
                        <em>Siap packing</em>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Tidak ada kardus yang menunggu.</p>
                )}
                {overview.pendingTotal > overview.pending.length && <p>{`${overview.pendingTotal - overview.pending.length} kardus lagi.`}</p>}
              </div>
            </section>
          )}
        </aside>
      </main>
      <footer className="kiosk-footer">
        <span className="scanner-status">
          <span className="status-dot" />
          {typed ? <code>{`${typed}▎`}</code> : focused ? 'Ketik atau scan, lalu Enter' : 'Klik layar ini supaya scanner aktif'}
        </span>
        <div>
          <span>
            <ScanBarcode size={18} />
            Scan BARCODE KARDUS di stiker PRODUKSI untuk menutup kardus
          </span>
          {recording && state.phase !== 'saving' && (
            <button type="button" className="obk-hold-open" onClick={() => setHoldOpen(true)}>
              <PackageMinus size={18} aria-hidden="true" />
              Hold barang
            </button>
          )}
          {recording && state.phase !== 'saving' && (
            <button type="button" onClick={() => setCancelOpen(true)}>
              <kbd>ESC</kbd>
              Batalkan kardus
            </button>
          )}
        </div>
      </footer>
      <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
        <DialogContent className="kiosk-cancel-dialog obk-hold">
          <DialogHeader>
            <DialogTitle>Hold barang</DialogTitle>
            <DialogDescription>{`BN ${carton?.bn ?? ''}. Pcs yang di-Hold dipisahkan, tidak masuk kardus, dan dilaporkan ke Admin.`}</DialogDescription>
          </DialogHeader>
          <form
            className="obk-hold-form"
            onSubmit={event => {
              event.preventDefault()
              void saveHold()
            }}
          >
            <label>
              Qty Hold (pcs)
              <input autoFocus inputMode="numeric" value={holdQty} onChange={event => setHoldQty(event.target.value.replace(/\D/g, ''))} />
            </label>
            <label>
              Alasan
              <input value={holdReason} maxLength={200} placeholder="mis. label miring, botol penyok" onChange={event => setHoldReason(event.target.value)} />
            </label>
            <Button type="submit" disabled={busy || !Number(holdQty) || holdReason.trim().length < 3}>
              Simpan Hold
            </Button>
            <Button type="button" variant="outline" onClick={() => setHoldOpen(false)}>
              Batal
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="kiosk-cancel-dialog">
          <DialogHeader>
            <DialogTitle>Batalkan kardus ini?</DialogTitle>
            <DialogDescription>{`${carton ? cartonLabel(carton) : ''} kembali ke antrean. Hitungan diulang dari nol dan rekaman ini tidak dipakai.`}</DialogDescription>
          </DialogHeader>
          <Button type="button" className="pk-danger" onClick={() => void cancel(false)}>
            Ya, batalkan
          </Button>
          {state.phase === 'scan' && state.scanned > 0 && carton && (
            <Button type="button" variant="outline" onClick={() => void cancel(true)}>
              {`Barang kurang (${state.scanned} dari ${carton.qty}), batalkan dan lapor admin`}
            </Button>
          )}
          <Button type="button" variant="outline" autoFocus onClick={() => setCancelOpen(false)}>
            Lanjut packing
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
