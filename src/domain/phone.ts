export const PHONE_RULE = 'Nomor HP tidak valid. Gunakan nomor seluler yang diawali 08 atau 62, contoh 081234567890.'

const SEPARATORS = /[\s().-]/g
const INDONESIAN_MOBILE = /^628[1-9]\d{7,10}$/

export const normalizePhone = (raw: string): string | null => {
  const compact = raw.replace(SEPARATORS, '')
  const international = compact.startsWith('08') ? `62${compact.slice(1)}` : compact.replace(/^\+(?=62)/, '')
  return INDONESIAN_MOBILE.test(international) ? international : null
}
