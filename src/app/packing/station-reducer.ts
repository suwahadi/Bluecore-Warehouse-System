import { pickNextCarton } from '@/domain/packing/next-carton'
import type { ScanInput } from '@/domain/packing/scan'
import { REJECTED_LABEL } from '@/domain/po/closure'
import {
  formatDiffGrams,
  formatGrams,
  formatKg,
  formatKgShort,
  MANUAL_WEIGHT_HINT,
  manualConfirmMessage,
  parseWeightGrams,
  WEIGHT_PROBLEM,
  weightCheck,
  weightMismatchMessage,
} from '@/domain/packing/weight'
import type { PackingCarton, WeightConfirmation } from '@/server/services/packing-service'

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
  pending: { diffGrams: number; labelGrams: number } | null
  manualPending: boolean
  confirmation: WeightConfirmation | null
  notice: StationNotice | null
  wrong: string | null
  closing: string | null
  lastSaved: { number: string; index: number; total: number } | null
  saved: SavedWindow | null
  broken: boolean
  wrongScans: number
  typedInputs: number
}

export type StationEvent =
  | { type: 'opened'; openId: string; carton: PackingCarton; typed?: boolean }
  | {
      type: 'retargeted'
      openId: string
      carton: PackingCarton
      labelText: string
      typed?: boolean
    }
  | { type: 'scan'; input: ScanInput; typed?: boolean }
  | { type: 'weight-entered'; text: string }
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
  pending: null,
  manualPending: false,
  confirmation: null,
  notice: null,
  wrong: null,
  closing: null,
  lastSaved: null,
  saved: null,
  broken: false,
  wrongScans: 0,
  typedInputs: 0,
}

const STEPS: Record<Exclude<StationPhase, 'idle'>, 3 | 4 | 5 | 6> = {
  scan: 3,
  weigh: 4,
  close: 5,
  saving: 6,
}

const ALL_STEPS_DONE = 7

const idleStep = (state: StationState, cameraReady: boolean): 1 | 2 | typeof ALL_STEPS_DONE => (state.saved ? ALL_STEPS_DONE : cameraReady ? 2 : 1)

export const stationStep = (state: StationState, cameraReady: boolean): 1 | 2 | 3 | 4 | 5 | 6 | typeof ALL_STEPS_DONE => (state.phase === 'idle' ? idleStep(state, cameraReady) : STEPS[state.phase])

const withNotice = (state: StationState, tone: StationNotice['tone'], text: string): StationState => ({ ...state, notice: { tone, text } })

const labelTextOf = (input: ScanInput): string | null => (input.kind === 'carton-barcode' ? input.barcode : input.kind === 'carton-code' ? input.code : null)

const isOwnLabel = (carton: PackingCarton, input: ScanInput): boolean => {
  const text = labelTextOf(input)
  return text !== null && (text === carton.barcode || text === carton.code || text === carton.label)
}

const cartonName = (carton: PackingCarton): string => `${carton.number} · Kardus ${carton.index}/${carton.total}`

const foreignLabelText = (carton: PackingCarton, input: ScanInput): string =>
  carton.rejectedLabels.includes(labelTextOf(input) ?? '') ? REJECTED_LABEL : `Ini label kardus lain. Selesaikan ${cartonName(carton)} dulu.`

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

export const weighNotice = (state: StationState, fallback: string): string => {
  if (state.pending) return weightMismatchMessage(state.pending.diffGrams)
  if (state.manualPending && state.weightGrams !== null) return manualConfirmMessage(state.weightGrams)
  if (state.carton?.labelWeightGrams === null) return MANUAL_WEIGHT_HINT
  return fallback
}

type WeightStep = { state: StationState; markers: string[] }

const unreadable = (state: StationState): string => {
  if (state.pending) return weightMismatchMessage(state.pending.diffGrams)
  if (state.manualPending && state.weightGrams !== null) return manualConfirmMessage(state.weightGrams)
  return WEIGHT_PROBLEM
}

export const enterWeight = (state: StationState, text: string): WeightStep => {
  const carton = state.carton
  if (state.phase !== 'weigh' || !carton) return { state, markers: [] }
  const empty = text.trim() === ''
  if (state.pending && empty)
    return {
      state: { ...state, phase: 'close', pending: null, confirmation: { check: 'menyimpang', labelGrams: state.pending.labelGrams }, notice: null },
      markers: [`Berat menyimpang ${formatDiffGrams(state.pending.diffGrams)} dikonfirmasi: isi kardus ditunjukkan ke kamera`],
    }
  if (state.manualPending && state.weightGrams !== null && empty)
    return {
      state: { ...state, phase: 'close', manualPending: false, confirmation: { check: 'manual', labelGrams: null }, notice: null },
      markers: [`Berat ditulis manual ${formatKgShort(state.weightGrams)} dikonfirmasi: angka timbangan dan isi kardus ditunjukkan ke kamera`],
    }
  const grams = parseWeightGrams(text)
  if (grams === null) return { state: { ...withNotice(state, 'error', unreadable(state)), confirmation: null }, markers: [] }
  const weighed = `Berat kardus ${formatKgShort(grams)}`
  const labelGrams = carton.labelWeightGrams
  if (labelGrams === null)
    return {
      state: { ...state, weightGrams: grams, pending: null, manualPending: true, confirmation: null, notice: { tone: 'info', text: manualConfirmMessage(grams) } },
      markers: [`${weighed} (ditulis manual)`],
    }
  const { check, diffGrams } = weightCheck(grams, labelGrams)
  const base = { ...state, weightGrams: grams, manualPending: false, confirmation: null }
  if (check === 'menyimpang' && diffGrams !== null)
    return {
      state: { ...base, pending: { diffGrams, labelGrams }, notice: { tone: 'error', text: weightMismatchMessage(diffGrams) } },
      markers: [weighed, `Berat menyimpang ${formatDiffGrams(diffGrams)} dari label ${formatKg(labelGrams)}`],
    }
  return { state: { ...base, phase: 'close', pending: null, notice: null }, markers: [weighed] }
}

const onRetarget = (state: StationState, event: Extract<StationEvent, { type: 'retargeted' }>): StationState => {
  if (state.phase !== 'close') return state
  const labelGrams = event.carton.labelWeightGrams
  const grams = state.weightGrams ?? 0
  const result = weightCheck(grams, labelGrams)
  const confirmed = state.confirmation?.check === result.check && state.confirmation.labelGrams === labelGrams
  const moved = { ...state, carton: event.carton, openId: event.openId, typedInputs: state.typedInputs + (event.typed ? 1 : 0) }
  if (result.check === 'sesuai' || confirmed) return { ...moved, phase: 'saving', notice: null, closing: event.labelText }
  const again = { ...moved, phase: 'weigh' as const, closing: null, confirmation: null }
  if (result.diffGrams !== null && labelGrams !== null)
    return { ...again, pending: { diffGrams: result.diffGrams, labelGrams }, manualPending: false, notice: { tone: 'error', text: weightMismatchMessage(result.diffGrams) } }
  return { ...again, pending: null, manualPending: true, notice: { tone: 'info', text: manualConfirmMessage(grams) } }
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

const onScan = (current: StationState, input: ScanInput, typed: boolean): StationState => {
  const carton = current.carton
  if (!carton || current.phase === 'idle' || current.phase === 'saving') return current
  const state = typed ? { ...current, typedInputs: current.typedInputs + 1 } : current
  if (state.broken) return withNotice(state, 'error', RECORDING_STOPPED)
  if (state.phase === 'close') return onClose(state, input)
  if (input.kind === 'po') return withNotice(state, 'error', 'Kardus sudah terbuka. Scan EAN produk tiap pcs.')
  if (input.kind === 'carton-barcode' || input.kind === 'carton-code') {
    if (!isOwnLabel(carton, input)) return { ...withNotice(state, 'error', foreignLabelText(carton, input)), wrongScans: state.wrongScans + 1 }
    return withNotice(state, 'info', state.phase === 'scan' ? `Isi belum penuh: ${state.scanned} dari ${carton.qty} pcs.` : weighNotice(state, 'Timbang dan isi berat dulu, lalu scan label ini.'))
  }
  if (state.phase === 'weigh') return withNotice(state, 'info', weighNotice(state, 'Isi sudah penuh. Timbang kardus dan isi beratnya.'))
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
    wrongScans: state.wrongScans + 1,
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
        typedInputs: event.typed ? 1 : 0,
      }
    case 'retargeted':
      return onRetarget(state, event)
    case 'scan':
      return onScan(state, event.input, event.typed ?? false)
    case 'weight-entered':
      return enterWeight(state, event.text).state
    case 'edit-weight':
      return state.phase === 'close' ? { ...state, phase: 'weigh', weightGrams: null, pending: null, manualPending: false, confirmation: null } : state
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
