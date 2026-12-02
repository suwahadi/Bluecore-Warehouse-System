export const WEIGHT_PROBLEM = 'Isi berat dalam gram, misalnya 12550.'

export const WEIGHT_TOLERANCE_GRAMS = 200

export type WeightCheckKind = 'sesuai' | 'menyimpang' | 'manual'

export const parseWeightGrams = (text: string): number | null => {
  const digits = text.trim().replace(/[.\s]/g, '')
  if (!/^\d{2,5}$/.test(digits)) return null
  const grams = Number(digits)
  return grams >= 50 && grams <= 60000 ? grams : null
}

export const formatGrams = (grams: number): string => `${grams.toLocaleString('id-ID')} gram`

export const formatKg = (grams: number): string => `${(grams / 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`

export const formatKgShort = (grams: number): string => `${(grams / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`

export const formatDiffGrams = (diffGrams: number): string => `${diffGrams < 0 ? '−' : '+'}${Math.abs(diffGrams).toLocaleString('id-ID')} g`

export const weightCheck = (weighedGrams: number, labelGrams: number | null): { check: WeightCheckKind; diffGrams: number | null } => {
  if (labelGrams === null) return { check: 'manual', diffGrams: null }
  const diffGrams = weighedGrams - labelGrams
  return { check: Math.abs(diffGrams) > WEIGHT_TOLERANCE_GRAMS ? 'menyimpang' : 'sesuai', diffGrams }
}

export const labelWeightOf = (qty: number, perBox: number | null, weightGrams: number | null): number | null => (perBox !== null && qty === perBox ? weightGrams : null)

export const weightMismatchMessage = (diffGrams: number): string => `BERAT TIDAK SESUAI (selisih ${formatDiffGrams(diffGrams)}). Tampilkan isi kardus ke kamera dengan jelas, lalu tekan Enter.`

export const manualConfirmMessage = (grams: number): string =>
  `Berat ${grams.toLocaleString('id-ID')} gram. Pastikan angka timbangan dan isi kardus terlihat di kamera dan berat sudah ditulis di label, lalu tekan Enter sekali lagi.`

export const MANUAL_WEIGHT_HINT = 'Tampilkan angka timbangan dan isi kardus ke kamera dengan jelas, tulis beratnya di label, lalu ketik berat dan tekan Enter.'
