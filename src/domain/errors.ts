export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_INACTIVE: 401,
  PRODUCER_INACTIVE: 401,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  OUT_OF_SCOPE: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  STEP_UP_REQUIRED: 403,
  PASSWORD_INVALID: 403,
  ORIGIN_MISMATCH: 403,
  SELF_CHANGE_FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  DUPLICATE: 409,
  LAST_SUPERADMIN: 409,
  LAST_PRODUCER_ADMIN: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA_TYPE: 415,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const

export type ErrorCode = keyof typeof ERROR_STATUS

const DEFAULT_MESSAGE: Record<ErrorCode, string> = {
  VALIDATION_FAILED: 'Isian belum valid.',
  INVALID_CREDENTIALS: 'Username atau password salah.',
  ACCOUNT_INACTIVE: 'Akun belum aktif. Hubungi pengelola akun.',
  PRODUCER_INACTIVE: 'Produsen untuk akun ini tidak aktif. Hubungi Bluecore.',
  UNAUTHENTICATED: 'Silakan masuk dengan username dan password.',
  FORBIDDEN: 'Peran Anda tidak memiliki akses untuk aksi ini.',
  OUT_OF_SCOPE: 'Akun ini di luar kelola Anda.',
  PASSWORD_CHANGE_REQUIRED: 'Buat password baru sebelum melanjutkan.',
  STEP_UP_REQUIRED: 'Masukkan password Anda untuk melanjutkan.',
  PASSWORD_INVALID: 'Password salah. Perubahan tidak disimpan.',
  ORIGIN_MISMATCH: 'Permintaan ditolak karena asal permintaan tidak dikenal.',
  SELF_CHANGE_FORBIDDEN: 'Peran dan status akun sendiri hanya bisa diubah pengelola lain.',
  NOT_FOUND: 'Data tidak ditemukan.',
  VERSION_CONFLICT: 'Data sudah diubah orang lain. Muat ulang lalu coba lagi.',
  DUPLICATE: 'Data yang sama sudah dipakai.',
  LAST_SUPERADMIN: 'Sisakan setidaknya satu superadmin aktif.',
  LAST_PRODUCER_ADMIN: 'Sisakan setidaknya satu admin aktif untuk produsen ini.',
  PAYLOAD_TOO_LARGE: 'Isi permintaan terlalu besar.',
  UNSUPPORTED_MEDIA_TYPE: 'Isi permintaan harus berformat JSON.',
  RATE_LIMITED: 'Terlalu banyak percobaan. Coba lagi nanti.',
  INTERNAL: 'Terjadi kesalahan di server.',
}

export class AppError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly fields?: Record<string, string>
  readonly retryAfterSeconds?: number

  constructor(code: ErrorCode, options: { message?: string; fields?: Record<string, string>; retryAfterSeconds?: number } = {}) {
    super(options.message ?? DEFAULT_MESSAGE[code])
    this.name = 'AppError'
    this.code = code
    this.status = ERROR_STATUS[code]
    this.fields = options.fields
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

export const isAppError = (value: unknown): value is AppError => value instanceof AppError

export const rateLimited = (retryAfterSeconds: number): AppError => {
  const wait = retryAfterSeconds < 60 ? `${retryAfterSeconds} detik` : `${Math.ceil(retryAfterSeconds / 60)} menit`
  return new AppError('RATE_LIMITED', { message: `Terlalu banyak percobaan. Coba lagi dalam ${wait}.`, retryAfterSeconds })
}
