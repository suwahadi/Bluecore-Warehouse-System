import { Workflow } from 'lucide-react'

export const WORK_FLOW_STEPS = [
  { who: 'Superadmin', title: 'PO masuk', detail: 'Bluecore membuat atau mengimpor PO.', status: 'Baru' },
  { who: 'Admin', title: 'Tanggal produksi dan label (BN/ED)', detail: 'Isi tanggal produksi (BN dan ED otomatis), cetak 1 label per kardus.', status: 'Siap picking' },
  { who: 'Staf', title: 'Packing', detail: 'Aktifkan kamera, scan nomor PO, scan tiap pcs, timbang, tutup, scan label lagi. Direkam kamera. Hold barang dilaporkan ke Admin.', status: 'Packing' },
  { who: 'Admin', title: 'Siap kirim → Siap jalan', detail: 'Kardus selesai dipacking langsung siap kirim. Di Pengiriman, pilih tanggal terbit PO (batch), pilih PO, lalu cetak surat jalan. Status jadi Siap jalan.', status: 'Siap jalan' },
  { who: 'Admin', title: 'Terkirim', detail: 'Upload surat jalan bertanda tangan penerima, lalu Update. Status jadi Terkirim.', status: 'Selesai' },
]

const flowTone = (status: string): string => (status === 'Siap jalan' || status === 'Selesai' ? 'done' : 'ready')

export function WorkFlow() {
  return (
    <section className="sop-panel ob-panel ob-flow" aria-labelledby="ob-flow-title">
      <header>
        <h2 id="ob-flow-title">
          <Workflow size={19} aria-hidden="true" />
          Alur kerja
        </h2>
      </header>
      <ol className="ob-flow-steps">
        {WORK_FLOW_STEPS.map((step, index) => (
          <li key={step.title}>
            <span className="ob-flow-no" aria-hidden="true">
              {index + 1}
            </span>
            <small className={`ob-flow-who is-${step.who.toLowerCase()}`}>{step.who}</small>
            <strong>{step.title}</strong>
            <p>{step.detail}</p>
            <span className={`resi-status tone-${flowTone(step.status)}`}>{step.status}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}
