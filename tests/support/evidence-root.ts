import path from 'node:path'

export const testEvidenceRoot = (root: string | null, envName = 'SURAT_JALAN_DIR'): string | null => {
  if (root === null) return null
  if (!path.basename(root).endsWith('-test')) throw new Error(`${envName} untuk tes harus berakhiran -test supaya folder asli tidak terhapus.`)
  return root
}
