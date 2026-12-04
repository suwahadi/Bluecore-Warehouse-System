export const EVIDENCE_LIMITS = { maxFiles: 5, maxFileBytes: 10 * 1024 * 1024 } as const

export type EvidenceKind = 'pdf' | 'jpg' | 'png'

export const EVIDENCE_MIME: Record<EvidenceKind, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png' }

const SIGNATURES: ReadonlyArray<[EvidenceKind, readonly number[]]> = [
  ['pdf', [0x25, 0x50, 0x44, 0x46]],
  ['jpg', [0xff, 0xd8, 0xff]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
]

export const evidenceKind = (bytes: Uint8Array): EvidenceKind | null => SIGNATURES.find(([, signature]) => signature.every((value, at) => bytes[at] === value))?.[0] ?? null

export const evidenceProblem = (files: ReadonlyArray<{ name: string; bytes: Uint8Array }>): string | null => {
  if (files.length === 0) return 'Pilih file surat jalan bertanda tangan.'
  if (files.length > EVIDENCE_LIMITS.maxFiles) return `Paling banyak ${EVIDENCE_LIMITS.maxFiles} file.`
  for (const file of files) {
    if (file.bytes.byteLength > EVIDENCE_LIMITS.maxFileBytes) return `File ${file.name} terlalu besar. Paling besar 10 MB.`
    if (!evidenceKind(file.bytes)) return `${file.name}: hanya PDF atau foto (PNG/JPG) yang bisa disimpan.`
  }
  return null
}
