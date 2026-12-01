export const WEIGHT_PROBLEM = 'Isi berat dalam gram, misalnya 12550.'

export const parseWeightGrams = (text: string): number | null => {
  const digits = text.trim().replace(/[.\s]/g, '')
  if (!/^\d{2,5}$/.test(digits)) return null
  const grams = Number(digits)
  return grams >= 50 && grams <= 60000 ? grams : null
}

export const formatGrams = (grams: number): string => `${grams.toLocaleString('id-ID')} gram`
