import path from 'node:path'

export const testEvidenceRoot = (root: string | null): string | null => {
  if (root === null) return null
  if (!path.basename(root).endsWith('-test')) throw new Error('SURAT_JALAN_DIR untuk tes harus berakhiran -test supaya folder bukti asli tidak terhapus.')
  return root
}
