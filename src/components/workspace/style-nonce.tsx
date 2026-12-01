'use client'

import { useEffect } from 'react'
import { setNonce } from 'get-nonce'
import { documentNonce } from './document-nonce'

export function StyleNonce() {
  useEffect(() => {
    const nonce = documentNonce(document)
    if (nonce) setNonce(nonce)
  }, [])
  return null
}
