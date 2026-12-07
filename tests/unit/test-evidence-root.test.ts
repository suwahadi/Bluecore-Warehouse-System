import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { testEvidenceRoot } from '../support/evidence-root'

test('folder bukti untuk tes harus berakhiran -test supaya folder asli tidak terhapus', () => {
  const testFolder = path.join('D:', 'app', 'storage', 'surat-jalan-test')
  assert.equal(testEvidenceRoot(testFolder), testFolder)
  assert.equal(testEvidenceRoot(null), null)
  assert.throws(() => testEvidenceRoot(path.join('D:', 'bukti', 'surat-jalan')), /SURAT_JALAN_DIR untuk tes harus berakhiran -test/)
  assert.throws(() => testEvidenceRoot(path.join('D:', 'bukti-test', 'surat-jalan')), /SURAT_JALAN_DIR untuk tes harus berakhiran -test/)
})

test('folder rekaman untuk tes juga harus berakhiran -test', () => {
  const testFolder = path.join('D:', 'app', 'storage', 'rekaman-test')
  assert.equal(testEvidenceRoot(testFolder, 'RECORDING_DIR'), testFolder)
  assert.throws(() => testEvidenceRoot(path.join('D:', 'app', 'storage', 'rekaman'), 'RECORDING_DIR'), /RECORDING_DIR untuk tes harus berakhiran -test/)
})
