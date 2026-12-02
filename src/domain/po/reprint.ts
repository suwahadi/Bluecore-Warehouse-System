export type ReprintKind = 'label' | 'batch'

export type ReprintStatus = 'menunggu' | 'disetujui' | 'ditolak' | 'dipakai'

export const REPRINT_STATUS_LABEL: Record<ReprintStatus, string> = {
  menunggu: 'Menunggu Superadmin',
  disetujui: 'Disetujui, siap dicetak',
  ditolak: 'Ditolak',
  dipakai: 'Sudah dicetak ulang',
}

export const REPRINT_KIND_LABEL: Record<ReprintKind, string> = { label: 'Cetak ulang label kardus', batch: 'Cetak ulang label batch' }

export type ReprintView = {
  id: string
  kind: ReprintKind
  poId: string | null
  number: string
  producer: string
  label: string
  index: number | null
  reason: string
  by: string
  at: string
  status: ReprintStatus
  decidedBy: string | null
  decidedAt: string | null
  note: string | null
  version: number
  usable: boolean
}

export type ReprintCartonStatus = 'siap' | 'packing' | 'selesai' | 'terkirim' | null

export const reprintUsable = (request: { kind: ReprintKind; status: ReprintStatus }, cartonStatus: ReprintCartonStatus): boolean =>
  request.status === 'disetujui' && (request.kind === 'batch' || (cartonStatus !== 'selesai' && cartonStatus !== 'terkirim'))

const GROUPS: Record<'superadmin' | 'admin', ReprintStatus[]> = { superadmin: ['menunggu', 'disetujui'], admin: ['disetujui', 'menunggu'] }

export const sortReprints = (items: ReprintView[], role: 'superadmin' | 'admin'): ReprintView[] => {
  const rank = (status: ReprintStatus): number => {
    const at = GROUPS[role].indexOf(status)
    return at < 0 ? GROUPS[role].length : at
  }
  return [...items].sort((a, b) => rank(a.status) - rank(b.status) || b.at.localeCompare(a.at))
}
