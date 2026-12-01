export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/
export const USERNAME_RULE = 'Username 3 sampai 32 karakter: huruf kecil, angka, titik, garis bawah, atau tanda hubung.'

export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

export const normalizeUsername = (raw: string): string => raw.trim().toLowerCase()

export const passwordProblem = (password: string, username: string): string | null => {
  const length = [...password].length
  if (length < PASSWORD_MIN_LENGTH) return `Password minimal ${PASSWORD_MIN_LENGTH} karakter.`
  if (length > PASSWORD_MAX_LENGTH) return `Password maksimal ${PASSWORD_MAX_LENGTH} karakter.`
  if (password.trim().toLowerCase() === normalizeUsername(username)) return 'Password tidak boleh sama dengan username.'
  return null
}
