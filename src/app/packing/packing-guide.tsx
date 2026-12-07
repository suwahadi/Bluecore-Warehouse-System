'use client'

import type { ReactNode } from 'react'
import { ArrowRight, Info, X } from 'lucide-react'
import { SopInline } from '@/components/sop/sop-inline'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { SopBundle } from '@/domain/sop/catalog'

const ROUTE = ['Aktifkan Kamera', 'Mulai Packing', 'Scan tiap pcs', 'Timbang', 'Tutup kardus', 'Scan label lagi']

const STEPS = [
  {
    title: 'Aktifkan Kamera',
    detail: 'Hubungkan kamera di panel kamera. Tunggu sampai kamera aktif.',
  },
  {
    title: 'Mulai Packing',
    detail: 'Scan barcode NOMOR PO. Kardus berikutnya PO itu dibuka otomatis (Kardus i/N tampil), daftar isi tampil dan rekaman dimulai. BARCODE KARDUS di PRODUKSI tetap bisa dipakai.',
  },
  {
    title: 'Scan tiap pcs sampai penuh',
    detail: 'Barang salah ditolak dan tidak dihitung. Sisihkan, lalu scan barang yang benar. Gunakan Hold barang untuk mencatat pcs yang perlu dipisahkan.',
  },
  {
    title: 'Timbang',
    detail: 'Isi berat kardus. Kardus tidak bisa ditutup sebelum berat diisi.',
  },
  {
    title: 'Tutup kardus, scan label lagi',
    detail: 'Tulis berat di label, tutup kardus di depan kamera, lalu scan BARCODE KARDUS di stiker PRODUKSI. Rekaman tersimpan dan kardus langsung Selesai packing.',
  },
]

type PackingGuideProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  className: string
  sop: SopBundle
  children: ReactNode
}

export function GuideBody({ sop }: { sop: SopBundle }) {
  return (
    <div className="workflow-body">
      <SopInline bundle={sop} />
      <p className="workflow-callout">
        <b>Stiker:</b> tempel stiker PRODUKSI sebelum packing; tempel stiker FULFILLMENT setelah kardus ditutup. FULFILLMENT memuat EAN produk yang sama dengan botol, jadi bisa terhitung sebagai pcs bila ikut discan. Isi kardus penuh dulu; kardus yang
        isinya tidak penuh dikerjakan terakhir. Scan barcode NOMOR PO untuk membuka kardus baru, lalu scan BARCODE KARDUS di stiker PRODUKSI untuk menutup.
      </p>
      <ol className="workflow-route" aria-label="Urutan alur">
        {ROUTE.map((label, index) => (
          <li key={label}>
            <span>{label}</span>
            {index < ROUTE.length - 1 && <ArrowRight size={17} aria-hidden="true" />}
          </li>
        ))}
      </ol>
      <ol className="workflow-steps">
        {STEPS.map((step, index) => (
          <li key={step.title}>
            <span className="workflow-number" aria-hidden="true">
              {index + 1}
            </span>
            <div>
              <h3>{step.title}</h3>
              <p>{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function PackingGuide({ open, onOpenChange, className, sop, children }: PackingGuideProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <div className={`workflow-bar ${className}`}>
        <h2>Packing</h2>
        {children}
        <button type="button" className="workflow-trigger" onClick={() => onOpenChange(true)}>
          <Info size={17} aria-hidden="true" />
          Alur & SOP
          <span className="sr-only"> Packing</span>
        </button>
      </div>
      <DialogContent className="workflow-dialog" showCloseButton={false} onEscapeKeyDown={event => event.stopPropagation()}>
        <DialogHeader className="workflow-dialog-heading">
          <DialogTitle>Alur Packing</DialogTitle>
          <DialogDescription>Aktifkan kamera, scan barcode NOMOR PO, scan tiap pcs sampai penuh, timbang, tutup, lalu scan BARCODE KARDUS di stiker PRODUKSI.</DialogDescription>
          <DialogClose className="workflow-close" aria-label="Tutup panduan">
            <X size={20} />
          </DialogClose>
        </DialogHeader>
        <GuideBody sop={sop} />
        <footer className="workflow-footer">
          <span />
          <DialogClose className="workflow-done">Mengerti</DialogClose>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
