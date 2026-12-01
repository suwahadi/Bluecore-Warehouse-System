'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { documentNonce } from '@/components/workspace/document-nonce'
import type { StickerData } from '@/server/services/production-service'
import { stickerPages } from './sticker-logic'
import { CartonSticker } from './stickers'

export function PrintStickers({ stickers, onDone }: { stickers: StickerData[]; onDone: () => void }) {
  const [mounted, setMounted] = useState(false)
  const done = useRef(onDone)

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    done.current = onDone
  }, [onDone])

  useEffect(() => {
    if (!mounted || stickers.length === 0) return
    let active = true
    const root = document.documentElement
    const pageStyle = document.createElement('style')
    const finish = () => {
      if (!active) return
      active = false
      window.removeEventListener('afterprint', finish)
      done.current()
    }
    const artwork = new Image()
    artwork.src = '/label/bagian-atas.png'
    artwork
      .decode()
      .catch(() => undefined)
      .then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      .then(() => {
        if (!active) return
        pageStyle.nonce = documentNonce(document)
        pageStyle.dataset.printPage = ''
        pageStyle.textContent = '@page{size:150mm 100mm;margin:0}'
        document.head.append(pageStyle)
        root.dataset.print = 'outbound'
        window.addEventListener('afterprint', finish)
        try {
          window.print()
        } finally {
          window.setTimeout(finish, 500)
        }
      })
    return () => {
      active = false
      pageStyle.remove()
      delete root.dataset.print
      window.removeEventListener('afterprint', finish)
    }
  }, [mounted, stickers])

  if (!mounted || stickers.length === 0) return null
  return createPortal(
    <div className="ol-print" aria-hidden="true">
      {stickerPages(stickers).map(page => (
        <CartonSticker key={`${page.sticker.index}-${page.kind}`} sticker={page.sticker} kind={page.kind} />
      ))}
    </div>,
    document.body,
  )
}
