'use client'

import { ExternalLink, X } from 'lucide-react'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { SourceDocument } from '@/domain/sop/documents'

export function DocumentDetails({ document }: { document: SourceDocument }) {
  return (
    <section>
      <h3>
        <ExternalLink size={18} aria-hidden="true" />
        Dokumen
      </h3>
      {document.link ? (
        <div className="ds-buttons">
          <a href={document.link} target="_blank" rel="noreferrer">
            <ExternalLink size={17} aria-hidden="true" />
            Lihat dokumen
          </a>
          <span className="ds-hint">{document.link.startsWith('/') ? 'Hanya baca, dibuka di tab baru.' : 'Hanya baca, dibuka di Google Docs/Drive.'}</span>
        </div>
      ) : (
        <p className="ds-hint">Dokumen belum ditentukan.</p>
      )}
    </section>
  )
}

export function DocumentDialog({ document, onClose }: { document: SourceDocument; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent className="ds-dialog" showCloseButton={false}>
        <DialogHeader className="ds-head">
          <DialogTitle>{document.name}</DialogTitle>
          <DialogDescription>
            {document.use}. File acuan: {document.file}.
          </DialogDescription>
          <DialogClose className="ds-close" aria-label="Tutup">
            <X size={18} aria-hidden="true" />
          </DialogClose>
        </DialogHeader>
        <div className="ds-body">
          <DocumentDetails document={document} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
