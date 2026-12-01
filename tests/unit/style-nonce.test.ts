import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentNonce } from '@/components/workspace/document-nonce'

test('nonce diambil dari properti script halaman, bukan atribut yang disembunyikan browser', () => {
  const script = { nonce: 'nonce-halaman', getAttribute: () => '' }
  const root = { querySelector: (selector: string) => (selector === 'script[nonce]' ? script : null) }
  assert.equal(documentNonce(root), 'nonce-halaman')
})

test('tanpa script ber-nonce hasilnya kosong', () => {
  assert.equal(documentNonce({ querySelector: () => null }), '')
})
