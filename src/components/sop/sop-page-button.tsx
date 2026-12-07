'use client'

import { useState } from 'react'
import { BookOpen, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { sopOf, type SopBundle, type SopId } from '@/domain/sop/catalog'
import { SopArticle } from './sop-article'
import { SopPicker } from './sop-picker'

export function SopPageButton({ bundle }: { bundle: SopBundle }) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<SopId | null>(null)
  const sops = bundle.sopIds.map(id => sopOf(id))
  const sop = sops.find(item => item.id === chosen) ?? sops[0]
  if (!sop) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button type="button" className="sop-button" aria-label={`SOP laman ini, ${sops.length} dokumen`} onClick={() => setOpen(true)}>
        <BookOpen size={17} aria-hidden="true" />
        SOP laman ini
      </button>
      <DialogContent className="sop-dialog" showCloseButton={false} onEscapeKeyDown={event => event.stopPropagation()}>
        <DialogHeader className="sop-dialog-head">
          <DialogTitle>SOP laman ini</DialogTitle>
          <DialogDescription>SOP yang berkaitan dengan pekerjaan di laman ini.</DialogDescription>
          <DialogClose className="sop-close" aria-label="Tutup SOP">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <div className="sop-dialog-body">
          {sops.length > 1 && <SopPicker sops={sops} value={sop.id} onChange={setChosen} />}
          <SopArticle sop={sop} cartons={bundle.cartons} showDiffers={bundle.showDiffers} heading="h2" />
        </div>
      </DialogContent>
    </Dialog>
  )
}
