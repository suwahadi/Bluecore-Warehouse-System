import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EVIDENCE_LIMITS, evidenceFileName, evidenceKind, evidenceProblem, pickEvidence, sjFileBase } from '@/domain/shipping/evidence'

const bytes = (...values: number[]) => new Uint8Array(values)
const PDF = new TextEncoder().encode('%PDF-1.7\n')
const JPG = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10)
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
const EXE = bytes(0x4d, 0x5a, 0x90, 0)

test('jenis file dari byte awal, bukan nama', () => {
  assert.equal(evidenceKind(PDF), 'pdf')
  assert.equal(evidenceKind(JPG), 'jpg')
  assert.equal(evidenceKind(PNG), 'png')
  assert.equal(evidenceKind(EXE), null)
  assert.equal(evidenceKind(new Uint8Array()), null)
})

test('pesan file: wajib, paling banyak 5, 10 MB per file, dan jenis per nama', () => {
  assert.equal(evidenceProblem([]), 'Pilih file surat jalan bertanda tangan.')
  assert.equal(evidenceProblem(Array.from({ length: 6 }, (_, i) => ({ name: `${i}.pdf`, bytes: PDF }))), 'Paling banyak 5 file.')
  const big = new Uint8Array(10 * 1024 * 1024 + 1)
  big.set(PDF)
  assert.equal(evidenceProblem([{ name: 'besar.pdf', bytes: big }]), 'File besar.pdf terlalu besar. Paling besar 10 MB.')
  assert.equal(evidenceProblem([{ name: 'surat.pdf', bytes: EXE }]), 'surat.pdf: hanya PDF atau foto (PNG/JPG) yang bisa disimpan.')
  assert.equal(evidenceProblem([{ name: 'foto.PDF', bytes: PNG }]), null)
  const exact = new Uint8Array(10 * 1024 * 1024)
  exact.set(PDF)
  assert.equal(evidenceProblem([{ name: 'pas.pdf', bytes: exact }]), null)
})

const picked = (name: string, size: number) => ({ name, size })

test('file di atas 10 MB ditolak di browser sebelum diunggah, dengan pesan yang sama seperti server', () => {
  const result = pickEvidence([picked('hal-1.jpg', 1024)], [picked('scan besar.pdf', EVIDENCE_LIMITS.maxFileBytes + 1), picked('hal-2.jpg', 2048)])
  assert.deepEqual(result.files.map(file => file.name), ['hal-1.jpg', 'hal-2.jpg'])
  assert.equal(result.error, 'File scan besar.pdf terlalu besar. Paling besar 10 MB.')
  assert.equal(evidenceProblem([{ name: 'scan besar.pdf', bytes: new Uint8Array(EVIDENCE_LIMITS.maxFileBytes + 1) }]), result.error)
})

test('pilihan file berhenti di 5 file dan file tepat 10 MB masih diterima', () => {
  const result = pickEvidence([picked('a.pdf', 1), picked('b.pdf', 1), picked('c.pdf', 1), picked('d.pdf', 1)], [picked('e.pdf', EVIDENCE_LIMITS.maxFileBytes), picked('f.pdf', 1)])
  assert.deepEqual(result.files.map(file => file.name), ['a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf'])
  assert.equal(result.error, 'Paling banyak 5 file.')
  assert.deepEqual(pickEvidence([], [picked('a.pdf', 1)]), { files: [picked('a.pdf', 1)], error: '' })
})

test('nama file surat jalan baku dari nomornya: garis miring menjadi garis bawah, urutan file bila lebih dari satu', () => {
  assert.equal(sjFileBase('SJ/CNTG/12-2026/005'), 'SJ_CNTG_12-2026_005')
  assert.equal(evidenceFileName('SJ/CNTG/12-2026/005', 'pdf', 1, 1), 'SJ_CNTG_12-2026_005.pdf')
  assert.equal(evidenceFileName('SJ/CNTG/12-2026/005', 'jpg', 2, 3), 'SJ_CNTG_12-2026_005-2.jpg')
})
