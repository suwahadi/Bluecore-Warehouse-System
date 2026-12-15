export const EVIDENCE_LIMITS = { maxFiles: 5, maxFileBytes: 10 * 1024 * 1024 } as const

export type EvidenceKind = 'pdf' | 'jpg' | 'png'

export const EVIDENCE_MIME: Record<EvidenceKind, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }

const SIGNATURES: ReadonlyArray<[EvidenceKind, readonly number[]]> = [
  ['pdf', [0x25, 0x50, 0x44, 0x46]],
  ['jpg', [0xff, 0xd8, 0xff]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
]

export const evidenceKind = (bytes: Uint8Array): EvidenceKind | null => SIGNATURES.find(([, signature]) => signature.every((value, at) => bytes[at] === value))?.[0] ?? null

export const sjFileBase = (number: string): string => number.replace(/[^A-Za-z0-9.-]+/g, '_')

export const evidenceFileName = (number: string, kind: EvidenceKind, index: number, total: number): string => `${sjFileBase(number)}${total > 1 ? `-${index}` : ''}.${kind}`

const tooLarge = (name: string): string => `File ${name} terlalu besar. Paling besar 10 MB.`

const tooMany = `Paling banyak ${EVIDENCE_LIMITS.maxFiles} file.`

export const evidenceProblem = (files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): string | null => {
  if (files.length === 0) return 'Pilih file surat jalan bertanda tangan.'
  if (files.length > EVIDENCE_LIMITS.maxFiles) return tooMany
  for (const file of files) {
    if (file.bytes.byteLength > EVIDENCE_LIMITS.maxFileBytes) return tooLarge(file.name)
    if (!evidenceKind(file.bytes)) return `${file.name}: hanya PDF atau foto (PNG/JPG) yang bisa disimpan.`
  }
  return null
}

export const pickEvidence = <T extends { name: string; size: number }>(current: readonly T[], picked: readonly T[]): { files: T[]; error: string } => {
  const oversized = picked.find(file => file.size > EVIDENCE_LIMITS.maxFileBytes)
  const next = [...current, ...picked.filter(file => file.size <= EVIDENCE_LIMITS.maxFileBytes)]
  const error = oversized ? tooLarge(oversized.name) : next.length > EVIDENCE_LIMITS.maxFiles ? tooMany : ''
  return { files: next.slice(0, EVIDENCE_LIMITS.maxFiles), error }
}
