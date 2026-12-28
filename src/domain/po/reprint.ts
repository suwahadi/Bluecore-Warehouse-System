export type ReprintKind = 'label' | 'batch' | 'sj'

export type ReprintStatus = 'menunggu' | 'disetujui' | 'ditolak' | 'sebagian' | 'dipakai' | 'batal'

export const REPRINT_STATUS_LABEL: Record<ReprintStatus, string> = {
  menunggu: 'Menunggu Superadmin',
  disetujui: 'Disetujui, siap dicetak',
  ditolak: 'Ditolak',
  sebagian: 'Sebagian dicetak',
  dipakai: 'Sudah dicetak ulang',
  batal: 'Batal, surat jalan dibatalkan',
}

export const REPRINT_KIND_LABEL: Record<ReprintKind, string> = { label: 'Cetak ulang label kardus', batch: 'Cetak ulang label batch', sj: 'Cetak ulang surat jalan' }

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
  shipmentId: string | null
  version: number
}

const GROUPS: Record<'superadmin' | 'admin', ReprintStatus[]> = { superadmin: ['menunggu', 'disetujui'], admin: ['disetujui', 'menunggu'] }

export const sortReprints = (items: ReprintView[], role: 'superadmin' | 'admin'): ReprintView[] => {
  const rank = (status: ReprintStatus): number => {
    const at = GROUPS[role].indexOf(status)
    return at < 0 ? GROUPS[role].length : at
  }
  return [...items].sort((a, b) => rank(a.status) - rank(b.status) || b.at.localeCompare(a.at))
}

export const pendingByProducer = (items: readonly ReprintView[]): Map<string, number> => {
  const counts = new Map<string, number>()
  for (const item of items) if (item.status === 'menunggu') counts.set(item.producer, (counts.get(item.producer) ?? 0) + 1)
  return counts
}

export const requestsFor = (items: readonly ReprintView[], producer: string): ReprintView[] => items.filter(item => producer === '' || item.producer === producer)
