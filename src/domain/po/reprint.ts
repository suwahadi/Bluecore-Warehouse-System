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
}

export const sortReprints = (items: ReprintView[]): ReprintView[] => [...items].sort((a, b) => (a.status === 'menunggu' ? 0 : 1) - (b.status === 'menunggu' ? 0 : 1) || b.at.localeCompare(a.at))
