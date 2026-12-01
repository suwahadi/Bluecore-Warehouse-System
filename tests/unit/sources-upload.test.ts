import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_FILE_BYTES, uploadSizeProblem } from '@/domain/sources/upload'

test('file lebih dari 80 MB ditolak di browser sebelum diunggah', () => {
  assert.equal(MAX_FILE_BYTES, 80 * 1024 * 1024)
  assert.equal(uploadSizeProblem(MAX_FILE_BYTES), null)
  assert.equal(uploadSizeProblem(MAX_FILE_BYTES + 1), 'File lebih dari 80 MB.')
})
