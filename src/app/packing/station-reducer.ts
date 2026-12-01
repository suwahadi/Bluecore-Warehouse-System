import { pickNextCarton } from '@/domain/packing/next-carton'
import type { ScanInput } from '@/domain/packing/scan'
import { formatGrams } from '@/domain/packing/weight'
import type { PackingCarton } from '@/server/services/packing-service'

export type StationPhase = 'idle' | 'scan' | 'weigh' | 'close' | 'saving'

export type StationNotice = {
  tone: 'info' | 'error' | 'success'
  text: string
}

export type SavedWindow = {
  title: string
  detail: string
  next: string | null
  poDone: boolean
}

export type StationState = {
  phase: StationPhase
  carton: PackingCarton | null
  openId: string | null
  scanned: number
  weightGrams: number | null
  notice: StationNotice | null
  wrong: string | null
  closing: string | null
  lastSaved: { number: string; index: number; total: number } | null
  saved: SavedWindow | null
  broken: boolean
}

export type StationEvent =
  | { type: 'opened'; openId: string; carton: PackingCarton }
  | {
      type: 'retargeted'
      openId: string
      carton: PackingCarton
      labelText: string
    }
  | { type: 'scan'; input: ScanInput }
  | { type: 'weighed'; grams: number }
  | { type: 'edit-weight' }
  | { type: 'saved'; message: string; next: string | null; poDone: boolean }
  | { type: 'cancelled' }
  | { type: 'notice'; tone: StationNotice['tone']; text: string }
  | { type: 'clear-notice' }
  | { type: 'clear-saved' }
  | { type: 'recording-broken' }

export type CloseAction = { kind: 'close' } | { kind: 'retarget'; labelText: string } | { kind: 'notice'; text: string }

export const RECORDING_STOPPED = 'Rekaman berhenti. Batalkan kardus ini, pulihkan kamera, lalu mulai ulang.'

export const CLOSE_LABEL = 'Untuk menutup, scan BARCODE KARDUS di stiker PRODUKSI kardus ini.'

export const INITIAL_STATION: StationState = {
  phase: 'idle',
  carton: null,
  openId: null,
  scanned: 0,
  weightGrams: null,
  notice: null,
  wrong: null,
  closing: null,
  lastSaved: null,
  saved: null,
  broken: false,
}

const STEPS: Record<Exclude<StationPhase, 'idle'>, 3 | 4 | 5 | 6> = {
  scan: 3,
  weigh: 4,
  close: 5,
  saving: 6,
}

export const stationStep = (state: StationState, cameraReady: boolean): 1 | 2 | 3 | 4 | 5 | 6 => (state.phase === 'idle' ? (cameraReady ? 2 : 1) : STEPS[state.phase])

const withNotice = (state: StationState, tone: StationNotice['tone'], text: string): StationState => ({ ...state, notice: { tone, text } })

const labelTextOf = (input: ScanInput): string | null => (input.kind === 'carton-barcode' ? input.barcode : input.kind === 'carton-code' ? input.code : null)

const isOwnLabel = (carton: PackingCarton, input: ScanInput): boolean => {
  const text = labelTextOf(input)
  return text !== null && (text === carton.barcode || text === carton.code || text === carton.label)
}

const cartonName = (carton: PackingCarton): string => `${carton.number} · Kardus ${carton.index}/${carton.total}`

export const closeLabel = (state: StationState, input: ScanInput): CloseAction => {
  if (state.carton && isOwnLabel(state.carton, input)) return { kind: 'close' }
  const text = labelTextOf(input)
  return text ? { kind: 'retarget', labelText: text } : { kind: 'notice', text: CLOSE_LABEL }
}

export const savedNext = (carton: PackingCarton): { next: string | null; poDone: boolean } => {
  const others = carton.poCartons.filter(row => row.index !== carton.index)
  if (others.every(row => row.status === 'selesai' || row.status === 'terkirim')) return { next: null, poDone: true }
  const perBox = Math.max(...carton.poCartons.map(row => row.qty))
  const candidates = others.map(row => ({
    id: String(row.index),
    index: row.index,
    status: row.status === 'belum' ? ('siap' as const) : row.status,
    packingBy: null,
    qty: row.qty,
    perBox,
    printed: row.status !== 'belum',
  }))
  const pick = pickNextCarton(candidates, '')
  return {
    next: 'id' in pick ? `Berikutnya: Kardus ${pick.id}/${carton.total} · scan NOMOR PO` : 'Berikutnya: kardus berikutnya · scan NOMOR PO',
    poDone: false,
  }
}

const onClose = (state: StationState, input: ScanInput): StationState => {
  if (input.kind === 'product') return withNotice(state, 'info', 'Kardus sudah penuh. Tutup kardus, lalu scan labelnya.')
  const action = closeLabel(state, input)
  if (action.kind === 'close')
    return {
      ...state,
      phase: 'saving',
      notice: null,
      closing: labelTextOf(input),
    }
  return action.kind === 'notice' ? withNotice(state, 'error', action.text) : state
}

const onScan = (state: StationState, input: ScanInput): StationState => {
  const carton = state.carton
  if (!carton || state.phase === 'idle' || state.phase === 'saving') return state
  if (state.broken) return withNotice(state, 'error', RECORDING_STOPPED)
  if (state.phase === 'close') return onClose(state, input)
  if (input.kind === 'po') return withNotice(state, 'error', 'Kardus sudah terbuka. Scan EAN produk tiap pcs.')
  if (input.kind === 'carton-barcode' || input.kind === 'carton-code') {
    if (!isOwnLabel(carton, input)) return withNotice(state, 'error', `Ini label kardus lain. Selesaikan ${cartonName(carton)} dulu.`)
    return withNotice(state, 'info', state.phase === 'scan' ? `Isi belum penuh: ${state.scanned} dari ${carton.qty} pcs.` : 'Timbang dan isi berat dulu, lalu scan label ini.')
  }
  if (state.phase === 'weigh') return withNotice(state, 'info', 'Isi sudah penuh. Timbang kardus dan isi beratnya.')
  if (input.kind === 'product' && input.ean13 === carton.ean13) {
    const scanned = state.scanned + 1
    return {
      ...state,
      scanned,
      wrong: null,
      notice: null,
      phase: scanned >= carton.qty ? 'weigh' : 'scan',
    }
  }
  const code = input.kind === 'product' ? input.ean13 : input.text
  return {
    ...state,
    wrong: code,
    notice: {
      tone: 'error',
      text: `BARANG SALAH. Scan barang yang benar. (${code} tidak dihitung)`,
    },
  }
}

const savedWindow = (state: StationState, carton: PackingCarton, next: string | null, poDone: boolean): SavedWindow => ({
  title: `KARDUS ${carton.index}/${carton.total} TERSIMPAN${poDone ? ' · PO SELESAI' : ''}`,
  detail: poDone ? `${carton.number} · semua kardus Selesai packing` : `${carton.number} · ${state.scanned} pcs · ${formatGrams(state.weightGrams ?? 0)} · Selesai packing`,
  next: poDone ? 'Scan barcode NOMOR PO lain untuk lanjut' : (next ?? 'Berikutnya: kardus berikutnya · scan NOMOR PO'),
  poDone,
})

export const stationReducer = (state: StationState, event: StationEvent): StationState => {
  switch (event.type) {
    case 'opened':
      return {
        ...INITIAL_STATION,
        lastSaved: state.lastSaved,
        phase: 'scan',
        carton: event.carton,
        openId: event.openId,
      }
    case 'retargeted':
      return state.phase === 'close'
        ? {
            ...state,
            phase: 'saving',
            carton: event.carton,
            openId: event.openId,
            notice: null,
            closing: event.labelText,
          }
        : state
    case 'scan':
      return onScan(state, event.input)
    case 'weighed':
      return state.phase === 'weigh' ? { ...state, phase: 'close', weightGrams: event.grams, notice: null } : state
    case 'edit-weight':
      return state.phase === 'close' ? { ...state, phase: 'weigh', weightGrams: null } : state
    case 'saved':
      return state.carton
        ? {
            ...INITIAL_STATION,
            lastSaved: {
              number: state.carton.number,
              index: state.carton.index,
              total: state.carton.total,
            },
            saved: savedWindow(state, state.carton, event.next, event.poDone),
            notice: { tone: 'success', text: event.message },
          }
        : state
    case 'cancelled':
      return { ...INITIAL_STATION, lastSaved: state.lastSaved }
    case 'notice':
      return withNotice(state, event.tone, event.text)
    case 'clear-notice':
      return state.broken ? state : { ...state, notice: null }
    case 'clear-saved':
      return { ...state, saved: null }
    case 'recording-broken':
      return state.carton
        ? {
            ...state,
            broken: true,
            wrong: null,
            notice: { tone: 'error', text: RECORDING_STOPPED },
          }
        : state
  }
}
