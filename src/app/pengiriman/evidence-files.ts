import { EVIDENCE_MIME, evidenceFileName, evidenceKind } from '@/domain/shipping/evidence'

const SIGNATURE_BYTES = 8

const namedFile = async (file: File, number: string, index: number, total: number): Promise<File> => {
  const kind = evidenceKind(new Uint8Array(await file.slice(0, SIGNATURE_BYTES).arrayBuffer()))
  if (!kind) return file
  return new File([file], evidenceFileName(number, kind, index, total), { type: EVIDENCE_MIME[kind], lastModified: file.lastModified })
}

export const namedEvidence = (files: readonly File[], number: string): Promise<File[]> => Promise.all(files.map((file, at) => namedFile(file, number, at + 1, files.length)))
